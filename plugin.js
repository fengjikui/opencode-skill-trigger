/**
 * opencode-skill-trigger
 *
 * OpenCode plugin that whispers skill suggestions and memory reminders
 * into user messages via chat.message hook + parts.push.
 *
 * See DESIGN.md for architecture, CONTEXT.md for glossary,
 * docs/adr/0001 for injection mechanism decision.
 */

import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// ── Config loading ──────────────────────────────────────────────────

function loadConfig() {
  const configPath = join(__dirname, "config.json");
  try {
    const raw = readFileSync(configPath, "utf-8");
    return JSON.parse(raw);
  } catch (err) {
    console.error("[skill-trigger] Failed to load config.json:", err?.message || err);
    return { skills: [], whisper: { prompt: "" }, skillHint: {}, debug: false };
  }
}

// ── Trivial message filter (skip greetings etc.) ────────────────────

const TRIVIAL_PATTERNS = [
  /^(hi|hello|hey|你好|嗨|哈喽|早|晚安|嗯|ok|okay|好的|收到)\s*[!！。.]*$/i,
];

function isTrivial(text) {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return TRIVIAL_PATTERNS.some((re) => re.test(trimmed));
}

// ── User text extraction ────────────────────────────────────────────

function extractUserText(output) {
  if (!output?.parts) return "";
  return output.parts
    .filter((p) => p.type === "text" && !p.synthetic)
    .map((p) => p.text || p.content || "")
    .join(" ");
}

// ── Skill hint matching ─────────────────────────────────────────────

function matchSkills(userText, skills) {
  if (!skills?.length) return [];
  const lower = userText.toLowerCase();
  return skills.filter((s) =>
    s.keywords?.some((k) => lower.includes(String(k).toLowerCase()))
  );
}

function buildSkillHint(hits, config) {
  if (!hits.length) return "";
  const names = hits.map((h) => h.skill).join("、");
  const flag = config.skillHint?.testFlag || "";
  return `用${names}。${flag ? " " + flag : ""}`.trim();
}

function buildWhisper(config) {
  const prompt = config.whisper?.prompt || "";
  if (!prompt) return "";
  const flag = config.whisper?.testFlag || "";
  return `${prompt}${flag ? " " + flag : ""}`.trim();
}

// ── Injection builder ───────────────────────────────────────────────

function buildInjection(userText, config) {
  const segments = [];

  const hits = matchSkills(userText, config.skills);
  if (hits.length) {
    segments.push(buildSkillHint(hits, config));
  }

  const whisper = buildWhisper(config);
  if (whisper) {
    segments.push(whisper);
  }

  return segments.join(" ");
}

// ── Plugin entry ────────────────────────────────────────────────────

const SkillTriggerPlugin = async (_input) => {
  const config = loadConfig();

  return {
    "chat.message": async (hookInput, output) => {
      try {
        const userText = extractUserText(output);
        if (isTrivial(userText)) return;

        const injection = buildInjection(userText, config);
        if (!injection) return;

        output.parts.push({
          id: `prt_skill-trigger-${Date.now()}`,
          sessionID: hookInput.sessionID,
          messageID: output.message?.id,
          type: "text",
          text: injection,
          synthetic: true,
        });

        if (config.debug) {
          console.log("[skill-trigger] injected:", injection);
        }
      } catch (err) {
        console.error("[skill-trigger] hook error:", err?.message || err);
      }
    },
  };
};

export { SkillTriggerPlugin };

export default {
  id: "skill-trigger",
  server: SkillTriggerPlugin,
};
