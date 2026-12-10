# PF-0001 — Foundation: live Egyptian voice conversation with interruption

## Raw Request

فهيم: مساعد شخصي بيتكلم مصري بالصوت في الوقت الحقيقي. بيقرا Gmail وGoogle Calendar ويرتب يومك، ويكتشف التعارض والحاجات المستعجلة، ويقترح خطة، وينفذ بعد موافقتك.

Requirements from the developer:
- محادثة صوتية real-time بالعامية المصرية مع مقاطعة طبيعية (Gemini Live native audio، الصوت الافتراضي Puck وقابل للتغيير).
- Gmail: يقرا ويلخص ويجهز ردود ومسودات، والإرسال بموافقة صريحة من المستخدم بس.
- Google Calendar: يعرض اليوم، يكتشف التعارض، يلاقي وقت فاضي، يحجز ويعدل بموافقة.
- Briefing صباحي ذكي وتوصيات استباقية (أولويات، تعارض، إيميلات محتاجة رد).
- ذاكرة شخصية وتفضيلات بيحفظها بموافقة المستخدم ويقدر ينساها.
- مهام وتذكيرات توصل على الموبايل عن طريق Telegram.
- تنفيذ طلبات متعددة الخطوات بخطة ظاهرة وإيصال حقيقي لكل فعل.
- قراءة حالة مشروع YallaFlow (read-only) والرد على «وصلنا لفين في تطويرك؟».
- واجهة صوتية premium: شريط اليوم، صوت مرسوم، كروت كبيرة، شاشة موافقة واضحة.
القيود: حساب Google مخصص للتجربة، الأسرار برا Git، مفيش أي فعل خارجي من غير موافقة.

Setup notes for the agent (from the New Project wizard):
Project: faheem, an empty project; the developer chose TypeScript, Node 22, React, Vite, Gemini Live as the stack, and nothing is generated yet. Development environment: local tools.
Set up TypeScript, Node 22, React, Vite, Gemini Live in this project with the developer: propose the official way to create it, and run nothing they have not approved.
Next: review these requirements with the developer, then confirm the local setup and the runtime profile.
When this work item finishes, propose the chosen stack, the development environment and the product goal as project knowledge, citing the generated files and the developer's choice in the New Project wizard (recorded in .yallaflow/config.yaml under project.origin).

## Routing

**Status:** pending

The coding agent must classify this request using the YallaFlow routing contract.

## Routing Decision

**Status:** routed
**Work type:** feature
**Scope:** bounded
**Confidence:** high
**Reason:** Foundation slice: the TypeScript workspace, the Gemini Live voice session with interruption and the server/web skeleton. Each further capability is routed as its own bounded item so the board shows them separately.
**Timestamp:** 2026-12-09T19:50:29.170Z
**Workflow:** feature
**Required capabilities:** discover, clarify, implement, verify, converge
**Behavior contract:** registry v10
**Skills:** context-discovery, requirement-clarification, implementation, verification, delivery-convergence
**Read-only:** no

## Intake

## Known Facts

## Open Questions

## Requirement

## Business Rules

## Acceptance Criteria

## Discovery

## Specification / Expected Behavior

## Implementation Plan

## Verification Evidence

## Decisions / Rulings

## Knowledge Updates

## Result
