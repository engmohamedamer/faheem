# PF-0011 — في ديمو حقيقي لفهيم حصلت مشكلة: الموديل نادى confirm_action لوحده قبل ما أنا أوافق.…

## Raw Request

في ديمو حقيقي لفهيم حصلت مشكلة: الموديل نادى confirm_action لوحده قبل ما أنا أوافق. السيرفر رفض التنفيذ (يعني بوابة الموافقة شغالة)، بس بعدها فهيم فضل يكرر نفس الاقتراح «جهزت مسودة الإيميل لأحمد واقترحت نقل المعاد… أأكد نقل المعاد؟» تلات مرات ورا بعض.

المتوقع:
- فهيم عمره ما ينادي confirm_action قبل ما المستخدم يوافق بصوته أو يدوس على زرار الموافقة.
- لو التنفيذ اترفض، يسكت ويستنى رد المستخدم، وما يكررش الاقتراح.

الكود المتعلق: server/approvals.ts و server/tools/propose.ts و server/live/persona.ts و server/live/session.ts. مرفق الـ transcript الحقيقي لصوت فهيم في الديمو (التكرار من ثانية 28 لثانية 77).

مهم: مفتاح Gemini ممكن يتحاسب عليه، فما تفتحش أي جلسة Gemini Live وما تكلمش Google أو Telegram الحقيقيين. اتحقق بالـ unit tests والـ typecheck والـ build ووضع FAHEEM_FAKE_GOOGLE بس.

## Routing

**Status:** pending

The coding agent must classify this request using the YallaFlow routing contract.

## Routing Decision

**Status:** routed
**Work type:** bug
**Scope:** bounded
**Confidence:** high
**Reason:** Classified by the user in the YallaFlow console.
**Timestamp:** 2026-12-10T13:49:08.265Z
**Workflow:** bug
**Required capabilities:** discover, systematic-debugging, implement, verify
**Behavior contract:** registry v10
**Skills:** context-discovery, systematic-debugging, implementation, verification
**Read-only:** no

## Intake

## Known Facts

## Open Questions

## Reproduction

## Evidence

## Hypothesis

## Root Cause

## Discovery

## Specification / Expected Behavior

## Implementation Plan

## Verification Evidence

## Decisions / Rulings

## Knowledge Updates

## Result

## Source Added

**Source ID:** SRC-0001
**Type:** file
**Name:** faheem-voice.txt

Raw source preserved in: `.yallaflow/sources/SRC-0001/faheem-voice.txt`. Read it directly; it is not duplicated here.
