# DESIGN.md - 政府采购智能问答系统设计规范

> 基于 web-design-engineer skill 的设计系统规范

---

## 1. 设计核心原则

**设计标准**：惊艳 > 功能。每一个像素都有意图，每一个交互都是故意的。

**设计风格**：政务系统风格，专业、克制、值得信赖。避免消费级和娱乐级设计模式。

**反 AI 模板**：
- ❌ 紫粉蓝渐变背景
- ❌ 左边框卡片装饰
- ❌ Inter/Roboto/Arial/Fraunces/system-ui 字体
- ❌ Emoji 作为图标
- ❌ 假数据、假统计、假 testimonial

---

## 2. 颜色系统 - oklch

使用感知均匀的 oklch 颜色空间，相同亮度值在视觉上亮度一致。

### 主色盘 - 深蓝 Navy

| Token | oklch 值 | 近似 hex |
|-------|----------|----------|
| primary | oklch(25% 0.08 250) | #1e3a5f |
| primary-light | oklch(32% 0.1 250) | #2d5a87 |
| primary-dark | oklch(18% 0.06 250) | #16304d |

### 强调色 - 薄荷绿 Mint

| Token | oklch 值 | 近似 hex |
|-------|----------|----------|
| accent | oklch(72% 0.14 160) | #18E299 |
| accent-hover | oklch(65% 0.14 160) | #12c887 |
| accent-muted | oklch(94% 0.04 160 / 0.12) | rgba(24,226,153,0.12) |

### 中性色

| Token | 用途 |
|-------|------|
| oklch(100% 0 0) | 背景白 |
| oklch(97% 0.01 250) | 背景次级 #f6f5f4 |
| oklch(15% 0.02 250) | 文字主色 |
| oklch(40% 0.02 250) | 文字次级 |
| oklch(92% 0.01 250 / 0.08) | 边框 |

---

## 3. 六步设计工作流

```
1. 理解需求 → 有信息缺口时主动提问
2. 收集设计上下文 → 代码 > 截图；从不凭空开始
3. 声明设计系统 → 颜色/字体/间距/动效，在 Markdown 中先说明再写代码
4. 展示 v0 草稿 → 占位符 + 布局 + tokens，让用户尽早纠正
5. 完整构建 → 组件/状态/动效；在关键决策点暂停确认
6. 验证 → 预交付检查清单
```

---

## 4. Design System 声明模板

在写代码前声明：

```markdown
Design Decisions:
- Color palette: primary (#1e3a5f) + accent (#18E299) + neutral
- Typography: Noto Sans SC / 思源黑体
- Spacing: 8px base unit
- Border-radius: 4-12px (小半径，专业感)
- Shadow: shadow-as-border pattern
- Motion: 150-300ms ease, subtle
```

---

## 5. 占位符原则

没有图标/图片时，占位符比手绘的假货更专业：

- 缺少图标 → `[icon]` 或 `□`
- 缺少头像 → 首字母圆形 + 颜色填充
- 缺少图片 → 16:9 比例占位卡
- 缺少数据 → 主动询问用户，不编造

占位符表示"这里需要真实素材"，假的表示"我偷懒了"。

---

## 6. 技术规范

### CSS 最佳实践

- 使用 CSS Grid + Flexbox 布局
- 通过 CSS custom properties 管理 design tokens
- 使用 `oklch()` 派生颜色 - 永远不凭空发明新色相
- 使用 `text-wrap: pretty` 改善换行
- 使用 `clamp()` 实现流体排版
- 支持 `@media (prefers-color-scheme)` 和 `@media (prefers-reduced-motion)`

### 不允许的模式

```
- const styles = { ... }   // 组件间会覆盖
- scrollIntoView          // iframe 环境会破坏滚动
- 紫粉蓝渐变背景
- Emoji 作为图标
- Inter/Roboto 字体
```

---

## 7. 代码检查清单

交付前必须通过：

- [ ] 控制台无错误/警告
- [ ] 目标视口渲染正确
- [ ] 交互组件包含 hover/focus/active/disabled/loading 状态
- [ ] 无文本溢出或截断
- [ ] 所有颜色来自声明的设计系统
- [ ] 无 AI 模板（渐变/Emoji/左边框卡片）
- [ ] 无占位符、未编造数据
- [ ] 语义化命名，易于后续修改

---

*设计系统版本 | 更新于 2026-04-22*