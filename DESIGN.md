# DESIGN.md — opencode-skill-trigger

## 概述

opencode plugin，通过`chat.message` hook往用户消息尾部追加自然语言提示，让AI自动加载skill和调memory_search。

补齐用户没说完的话，让用户偷懒。不是提醒用户敲命令，是提醒AI该干什么。

## 架构

```
用户发消息
    ↓
chat.message hook触发
    ↓
从output.parts提取用户文本
    ↓
┌─────────────────┐     ┌─────────────────┐
│ skill-hint匹配   │     │ whisper注入      │
│ 子串匹配keywords │     │ 每轮固定注入     │
│ 命中→生成提示    │     │ 从config读prompt │
└────────┬────────┘     └────────┬────────┘
         │                       │
         └───────────┬───────────┘
                     ↓
            parts.push(合成part)
                     ↓
            AI收到"用户消息+注入提示"
                     ↓
            AI当命令执行：加载skill / memory_search
```

## 文件结构

```
opencode-skill-trigger/
├── plugin.js          # 入口：hook注册、匹配、注入
├── config.json        # 配置：skills数组 + whisper prompt
├── package.json
├── CONTEXT.md         # 术语表
├── DESIGN.md          # 本文档
├── docs/adr/
│   └── 0001-injection-mechanism.md
└── README.md
```

## 配置文件 (config.json)

```json
{
  "skills": [
    {
      "skill": "grilling",
      "keywords": ["审", "漏洞", "stress-test", "挑刺", "质疑"]
    },
    {
      "skill": "to-prd",
      "keywords": ["PRD", "需求文档", "写文档"]
    }
  ],
  "whisper": {
    "prompt": "先memory_search相关记忆。",
    "testFlag": "[skill-trigger已生效]"
  },
  "skillHint": {
    "testFlag": "[skill-hint已生效]"
  }
}
```

**字段说明**：

| 字段 | 作用 |
|------|------|
| `skills[]` | skill关键词映射表 |
| `skills[].skill` | skill名称（用于提示措辞） |
| `skills[].keywords[]` | 触发关键词，子串匹配，不区分大小写 |
| `whisper.prompt` | 每轮注入的memory提醒，自然话 |
| `whisper.testFlag` | whisper注入末尾的测试标志，生产删掉 |
| `skillHint.testFlag` | skill-hint注入末尾的测试标志，生产删掉 |

## 注入逻辑

### Skill Hint（有命中才注入）

```js
function buildSkillHint(userText, skills) {
  const hits = skills.filter(s =>
    s.keywords.some(k => userText.toLowerCase().includes(k.toLowerCase()))
  );
  if (hits.length === 0) return null;

  // 自然话，命令式措辞
  const skillNames = hits.map(h => h.skill).join("、");
  return `用${skillNames}。`;
}
```

**注入示例**：
- 用户说"审下这个方案有没有漏洞"
- 匹配到grilling（"审""漏洞"）
- 注入：`用grilling审。`

多skill命中：
- 用户说"审下方案然后写PRD"
- 匹配到grilling（"审"）+ to-prd（"PRD"）
- 注入：`用grilling、to-prd。`

### Memory Whisper（每轮注入）

```js
function buildWhisper(config) {
  return config.whisper.prompt; // "先memory_search相关记忆。"
}
```

### 合并注入

```js
function buildInjection(userText, config) {
  const parts = [];
  const hint = buildSkillHint(userText, config.skills);
  if (hint) parts.push(hint + " " + config.skillHint.testFlag);

  const whisper = buildWhisper(config);
  parts.push(whisper + " " + config.whisper.testFlag);

  return parts.join(" ");
}
```

**最终注入文本示例**：
```
用grilling审。 [skill-hint已生效] 先memory_search相关记忆。 [skill-trigger已生效]
```

## Hook实现

```js
export default {
  id: "skill-trigger",
  server: (input) => {
    return {
      "chat.message": async (hookInput, output) => {
        const userText = extractUserText(output);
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
      },
    };
  },
};
```

### extractUserText

从`output.parts`提取用户实际输入文本，跳过synthetic part：

```js
function extractUserText(output) {
  return output.parts
    .filter(p => p.type === "text" && !p.synthetic)
    .map(p => p.text || p.content || "")
    .join(" ")
    .toLowerCase();
}
```

## 安装

### 本地开发
```bash
# 1. clone或建项目到github目录
# 2. 在opencode.jsonc的plugins数组加路径
{
  "plugins": [
    "./plugins/caveman/plugin.js",
    "/mnt/d/dev/github/project/opencode-skill-trigger/plugin.js"
  ]
}
```

### 发布（未来）
```bash
npm publish
# 用户安装
npx skills@latest add opencode-skill-trigger
```

## 测试验证

1. 装到plugins目录，重启opencode
2. 发消息"审下这个方案" → 应看到注入"用grilling审。"
3. 发消息"hi" → 应只看到whisper"先memory_search。"
4. AI的thinking里应出现"当前已加载grilling"或"先调memory_search"的迹象
5. 确认无误后删config.json里的testFlag

## 跟cerebro/acp的关系

| 项 | cerebro | acp | skill-trigger |
|----|---------|-----|---------------|
| 注入位置 | parts.unshift(头部) | system追加 + messages push | parts.push(尾部) |
| 触发 | API召回(20秒) | token阈值 | 关键词匹配(毫秒) |
| 内容 | 搜到的记忆 | 压缩nudge | skill建议+memory提醒 |
| 卡TUI | 是(API慢) | 否 | 否(纯本地) |

## 决策来源

本文档基于grilling Q1-Q9的审查结果，详见会话记录。
