# CONTEXT.md — opencode-skill-trigger

## 术语表

### Skill Hint
用户消息中检测到关键词时，插件往用户消息尾部追加的自然语言提示。目的是让AI自动加载匹配的skill，而不是提醒用户敲命令。

**例**：用户说"审下这个方案有没有漏洞"，插件追加"用grilling审。"——AI看到后自动加载grilling skill。

### Memory Whisper
每轮对话都注入的固定提示，提醒AI先调memory_search再回答。prompt从config.json读取，方便调优。

**例**：追加"先memory_search相关记忆。"

### 注入 (Injection)
插件往用户消息的parts数组追加合成text part的动作。走opencode的`chat.message` hook，用`output.parts.push()`。

### 合成 Part (Synthetic Part)
插件造的text part，标记`synthetic: true`。结构照搬cerebro：`{id, sessionID, messageID, type:"text", text, synthetic:true}`。

### 触发标志 (Test Flag)
注入内容末尾的标记字符串（如`[skill-trigger已生效]`），用于测试时确认插件工作。放在config.json里，生产环境删掉即可。

### 配置文件 (config.json)
单文件配置，含skills数组（关键词→skill映射）和whisper对象（每轮注入的prompt）。外部可编辑，不改代码。

### 命令式措辞
注入内容用命令语气（"用grilling审""先memory_search"），不用建议语气（"建议加载""可以考虑"）。因为注入追加在用户消息后面，AI当用户命令执行。
