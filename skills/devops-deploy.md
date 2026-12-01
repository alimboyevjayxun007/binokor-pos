# Skill: ishga tushirish va deploy

Yuklash sharti: server sozlamasi, muhit o'zgaruvchilari, chiqarish.

## Holat
Repoda Docker Compose, Nginx va CI/CD fayllari yo'q. Qo'shilishi alohida reja va tasdiq talab qiladi.

## Chiqarishdan oldin
1. `./tekshiruvlar.sh --integratsiya 2` to'liq yashil.
2. `docs/ISHGA-TUSHIRISH.md` ro'yxati; `npm run prod:check`.
3. `pg_dump` zaxirasi, so'ng faqat yangi migratsiyalar.
4. Maxfiy qiymatlar faqat server muhitida; namuna — `.env.example`.

## Tasdiqsiz bajarilmaydi
Deploy, `sudo`, `git push`, `DROP`/`TRUNCATE`, ishlayotgan serverga SQL.
