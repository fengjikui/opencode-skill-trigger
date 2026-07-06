# ADR-0001: 注入机制 — chat.message hook + parts.push

**Date**: 2026-07-03
**Status**: Accepted

## Context

opencode-skill-trigger需要往AI的输入流注入两类提示：
1. **Skill Hint** — 关键词匹配到skill时，提醒AI自动加载
2. **Memory Whisper** — 每轮提醒AI先memory_search

opencode有两个可能的注入路径：

### 路径A：system prompt追加
走`experimental.chat.system.transform` hook，往`output.system`数组追加字符串。

**已有先例**：cerebro的`timeMemorySystemHook`，acp的`createSystemPromptHandler`。

**问题**：system prompt对AI是背景噪音。cerebro已验证——注入了memory提醒但AI从不主动执行，形同虚设。

### 路径B：用户消息追加
走`chat.message` hook，往`output.parts`数组push合成text part。

**已有先例**：cerebro的`chatMessageRecallHook`用`parts.unshift`，acp的`createSuffixMessage`在messages数组末尾push合成user message。

**优势**：追加在用户消息后面，AI当用户命令执行，不是背景建议。

## Decision

**走路径B：`chat.message` hook + `output.parts.push()`。**

具体实现：
- 注册`chat.message` hook
- 从`output.parts`提取用户消息文本
- 关键词匹配（子串、不区分大小写）
- 命中时`output.parts.push()`合成text part，结构照搬cerebro
- whisper每轮注入，skill-hint有命中才注入

## Consequences

### 正面
- AI把注入当用户命令执行，解决cerebro"提醒失效"根因
- 纯本地关键词匹配，毫秒级，不卡TUI（cerebro召回API卡20秒的问题不存在）
- 配合命令式措辞，执行率高

### 负面
- parts.push可能被opencode截断清空（师尊历史踩坑）——用cerebro验证过的push格式规避
- 合成part如果结构不对可能被opencode忽略——照搬cerebro格式

### 风险缓解
- part结构严格照搬cerebro：`{id:"prt_skill-trigger-${Date.now()}", sessionID, messageID:output.message?.id, type:"text", text, synthetic:true}`
- 先写最小验证plugin，确认注入可见再扩展功能
