# Skill: frontend UI

Yuklash sharti: `02-frontend/` o'zgarishi.

## Qoidalar
- Avval `src/shared/ui` dagi komponentlar; ranglar `styles/tokens.css` dan.
- Server holati TanStack Query; kalitlar `queryKeys.ts`; HTTP faqat `shared/lib/api.ts`.
- Har sahifada yuklanish, xato va bo'sh holat.
- Sahifalangan ro'yxat: `usePageClamp`.
- Tugma va sahifa `can(user, '<kod>')` bilan yashiriladi (`features/auth/access.ts`), rol faqat backend ham rol bo'yicha hal qiladigan joyda. Himoya backendda.
- Backendda yo'q endpointga tugma ulanmaydi: testlar API ni mock qiladi, shuning uchun kontraktni controller bilan solishtiring.
- Foydalanuvchiga ko'rinadigan matn o'zbekcha.

## Tekshiruv
`npx tsc -b`, `npx oxlint src/`, `npm test`, `npm run build`; ko'rinadigan o'zgarish brauzerda tekshiriladi.
