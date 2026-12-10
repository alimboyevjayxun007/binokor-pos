#!/usr/bin/env bash
#
# BINOKOR — TEKSHIRUV DARVOZASI
# =============================================================================
# Har bir bo'lim oxirida qo'lda yurgizilgan bir xil tekshiruvlarni (tsc, lint,
# unit, e2e, build, integratsiya skripti, strukturaviy invariantlar) BITTA
# ishonchli buyruqqa jamlaydi. Hech narsani yozmaydi/o'zgartirmaydi —
# `binokor_db`ga FAQAT O'QISH so'rovlari, e2e/integratsiya FAQAT
# `binokor_test`da.
#
# Ishlatish:  ./tekshiruvlar.sh [bayroqlar]
#   --yordam bilan to'liq ro'yxatni ko'ring.
# =============================================================================
set -uo pipefail

# -----------------------------------------------------------------------------
# 0) Yo'llar — yo'lda bo'sh joy bor, HAR DOIM qo'shtirnoqda ishlatiladi.
# -----------------------------------------------------------------------------
REPO="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKEND="$REPO/03-backend"
FRONTEND="$REPO/02-frontend"
DATABASE="$REPO/04-database"
ENV_FILE="$BACKEND/.env"

# -----------------------------------------------------------------------------
# 1) Argumentlar
# -----------------------------------------------------------------------------
UNIT_N=2
E2E_N=3
FRONT_N=2
TEZ=0
BAZANI_SAQLA=0
INTEGRATSIYA=0
INTEGRATSIYA_N=2
RLS_ISTISNO=("audit_logs")
RLS_ISTISNO_BERILDI=0
# 2026-11-24: oldingi qiymat "48/18/109/93" ESKIRGAN edi. Baza egasi
# 2026-11-17 da ilova orqali HAQIQIY sotuv qilgan (SOT-2026-000110,
# mijoz "Mega Qurilish" MChJ, 216 000 so'm, 1 ta to'lov) — bu test
# artefakti EMAS, shuning uchun o'chirilmaydi, balki kutilgan qiymat
# yangilanadi: orders 109->110, payments 93->94.
DB_KUTILGAN="48/18/110/94"
# Yiqilgan progonlarning to'liq logi shu papkaga saqlanadi (.gitignore da).
LOG_PAPKA="${LOG_PAPKA:-./.tekshiruv-loglar}"
JSON_OUT=""

yordam_matni() {
  cat <<'EOF'
BINOKOR — tekshiruv darvozasi (./tekshiruvlar.sh)

Bitta buyruq bilan butun loyihani tekshiradi: statik tahlil, unit/e2e/frontend
testlar (ketma-ket bir necha marta), buildlar, strukturaviy invariantlar va
(ixtiyoriy) to'liq integratsiya skripti.

Bayroqlar:
  --e2e N              backend e2e testlarni N marta ketma-ket yurgizadi (standart: 3)
  --unit N             backend unit testlarni N marta ketma-ket yurgizadi (standart: 2)
  --front N            frontend (vitest) testlarni N marta ketma-ket yurgizadi (standart: 2)
  --integratsiya [N]   04-database/testlar/integratsiya-test.py ni N marta yurgizadi
                       (standart N: 2). Jonli backendni binokor_test da ko'taradi,
                       oxirida ALBATTA to'xtatadi.
  --tez                faqat statik tahlil + har testdan BIR progon (tezkor tekshiruv;
                       buildlar, strukturaviy invariantlar va integratsiya o'tkazib
                       yuboriladi)
  --rls-istisno JADVAL store_id/RLS solishtirishda shu jadvalni ATAYLAB istisno deb
                       hisoblaydi (bir necha marta berilishi mumkin). Standart: audit_logs
                       (loyihada hujjatlashtirilgan, ataylab RLS'siz qoldirilgan jadval —
                       qarang docs/NUQSONLAR-REGISTRI.md va 04-database/sql/26-*.sql)
  --bazani-saqla       binokor_test qayta yaratilmaydi (standart: har yurishda
                       01-schema, 02-indexes, 03-views dan toza holda yaratiladi)
  --db-kutilgan "a/b/c/d"  binokor_db dagi kutilgan products/customers/orders/payments
                       qator sonlari (standart: "48/18/110/94")
  --json FAYL          natijani JSON ko'rinishida shu faylga ham yozadi (CI uchun)
  --yordam, -h         shu matn

Misollar:
  ./tekshiruvlar.sh --tez
  ./tekshiruvlar.sh --unit 3 --e2e 5 --front 3
  ./tekshiruvlar.sh --integratsiya 2 --json natija.json

Chiqish kodi: hammasi yashil bo'lsa 0, aks holda 1.
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --e2e) E2E_N="${2:?--e2e uchun son kerak}"; shift 2 ;;
    --unit) UNIT_N="${2:?--unit uchun son kerak}"; shift 2 ;;
    --front) FRONT_N="${2:?--front uchun son kerak}"; shift 2 ;;
    --integratsiya)
      INTEGRATSIYA=1
      if [[ $# -ge 2 && "$2" =~ ^[0-9]+$ ]]; then
        INTEGRATSIYA_N="$2"; shift 2
      else
        shift 1
      fi
      ;;
    --tez) TEZ=1; shift 1 ;;
    --rls-istisno)
      if [[ $RLS_ISTISNO_BERILDI -eq 0 ]]; then RLS_ISTISNO=(); RLS_ISTISNO_BERILDI=1; fi
      RLS_ISTISNO+=("${2:?--rls-istisno uchun jadval nomi kerak}")
      shift 2
      ;;
    --bazani-saqla) BAZANI_SAQLA=1; shift ;;
    --db-kutilgan) DB_KUTILGAN="${2:?--db-kutilgan uchun \"a/b/c/d\" kerak}"; shift 2 ;;
    --json) JSON_OUT="${2:?--json uchun fayl nomi kerak}"; shift 2 ;;
    --yordam|-h|--help) yordam_matni; exit 0 ;;
    *) echo "Noma'lum argument: $1" >&2; echo "Yordam uchun: --yordam" >&2; exit 2 ;;
  esac
done

if [[ $TEZ -eq 1 ]]; then
  UNIT_N=1; E2E_N=1; FRONT_N=1
fi

# -----------------------------------------------------------------------------
# 2) Ranglar (faqat TTY bo'lsa)
# -----------------------------------------------------------------------------
if [[ -t 1 ]]; then
  C_RED=$'\033[0;31m'; C_GREEN=$'\033[0;32m'; C_YELLOW=$'\033[0;33m'
  C_BLUE=$'\033[0;34m'; C_BOLD=$'\033[1m'; C_RESET=$'\033[0m'
else
  C_RED=""; C_GREEN=""; C_YELLOW=""; C_BLUE=""; C_BOLD=""; C_RESET=""
fi

OK_BELGI="${C_GREEN}✅${C_RESET}"
FAIL_BELGI="${C_RED}❌${C_RESET}"
SKIP_BELGI="${C_YELLOW}➖${C_RESET}"
WARN_BELGI="${C_YELLOW}⚠️${C_RESET}"

# -----------------------------------------------------------------------------
# 3) Natijalarni yig'ish uchun massivlar
# -----------------------------------------------------------------------------
STAGE_NOMI=()
STAGE_HOLAT=()     # OK | FAIL | SKIP
STAGE_TAFSILOT=()
STAGE_VAQT=()
OGOHLANTIRISHLAR=()

natija_qoshish() {
  STAGE_NOMI+=("$1")
  STAGE_HOLAT+=("$2")
  STAGE_TAFSILOT+=("$3")
  STAGE_VAQT+=("$4")
}

ogohlantirish() {
  OGOHLANTIRISHLAR+=("$1")
  echo "  ${WARN_BELGI} OGOHLANTIRISH: $1"
}

bosqich_sarlavha() {
  echo
  echo "${C_BOLD}${C_BLUE}── $1 ──${C_RESET}"
}

# -----------------------------------------------------------------------------
# 4) .env dan DB kirish ma'lumotlarini o'qish (faylga yozilmaydi, logga
#    chiqarilmaydi — faqat PGPASSWORD orqali ichki ishlatiladi).
# -----------------------------------------------------------------------------
env_qiymat() {
  local kalit="$1"
  if [[ -f "$ENV_FILE" ]]; then
    grep -E "^${kalit}=" "$ENV_FILE" | tail -1 | cut -d'=' -f2-
  fi
}

DB_HOST="$(env_qiymat DB_HOST)"; DB_HOST="${DB_HOST:-127.0.0.1}"
DB_PORT="$(env_qiymat DB_PORT)"; DB_PORT="${DB_PORT:-5432}"
DB_USER="$(env_qiymat DB_USER)"; DB_USER="${DB_USER:-postgres}"
DB_PASSWORD="$(env_qiymat DB_PASSWORD)"
DB_NAME_MAIN="$(env_qiymat DB_NAME)"; DB_NAME_MAIN="${DB_NAME_MAIN:-binokor_db}"
DB_NAME_TEST="binokor_test"

db_sql() {
  # $1 = baza nomi, $2 = SQL so'rov (FAQAT O'QISH uchun ishlatiladi)
  PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$1" -tAc "$2" 2>/dev/null
}

db_mavjud() {
  PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d postgres -tAc \
    "SELECT 1 FROM pg_database WHERE datname='$1'" 2>/dev/null | grep -q 1
}

# -----------------------------------------------------------------------------
# 5) Yordamchi: bitta buyruqni berilgan papkada ishga tushirish, vitest-uslubi
#    natijani ("Tests  N passed (M)") chiqarishdan ajratib olish.
# -----------------------------------------------------------------------------
vitest_qatorini_oqi() {
  # stdin — log fayli mazmuni; chiqarish: "passed/failed/skipped/jami"
  local log="$1"
  local qator
  qator=$(grep -E '^\s*Tests\s' "$log" | tail -1 || true)
  local passed failed jami
  passed=$(echo "$qator" | grep -oE '[0-9]+ passed' | grep -oE '[0-9]+' | head -1); passed="${passed:-0}"
  failed=$(echo "$qator" | grep -oE '[0-9]+ failed' | grep -oE '[0-9]+' | head -1); failed="${failed:-0}"
  jami=$(echo "$qator" | grep -oE '\([0-9]+\)' | tr -d '()' | head -1); jami="${jami:-0}"
  echo "${passed}/${jami} (${failed} yiqildi)"
}

# Testni N marta ketma-ket yurgizadi. $1=nomi $2=papka $3=buyruq(eval) $4=marta
takrorlab_test_yurgiz() {
  local nomi="$1" papka="$2" buyruq="$3" marta="$4"
  local boshlandi=$SECONDS
  local hammasi_ok=1
  local tafsilotlar=()
  for ((i = 1; i <= marta; i++)); do
    local log
    log="$(mktemp)"
    local rc
    if (cd "$papka" && eval "$buyruq") >"$log" 2>&1; then
      rc=0
    else
      rc=$?
    fi
    local xulosa
    xulosa="$(vitest_qatorini_oqi "$log")"
    # Himoya chizig'i: hatto rc=0 bo'lsa ham, "Tests" qatorida "N failed"
    # ko'rinsa (masalan noto'g'ri sababdan muvaffaqiyatli chiqish kodi
    # qaytgan holatlar) — baribir YIQILDI deb hisoblanadi.
    local failed_soni
    failed_soni=$(echo "$xulosa" | grep -oE '\([0-9]+ yiqildi\)' | grep -oE '[0-9]+')
    if [[ $rc -ne 0 || "${failed_soni:-0}" != "0" ]]; then
      rc=${rc:-1}
      [[ "$rc" == "0" ]] && rc=1
      hammasi_ok=0
      # NUQSON (2026-11-25): ilgari bu yerda FAQAT `tail -n 15` chiqarilib,
      # vaqtinchalik log DARHOL o'chirilardi. Vitest esa yiqilgan testlar
      # ro'yxatini chiqish BOSHIDA, xulosani esa OXIRIDA yozadi — natijada
      # oxirgi 15 qator deyarli har doim faqat "Tests N failed" xulosasini
      # ko'rsatardi va QAYSI test yiqilgani YO'QOLARDI. Bu kamchilik uch
      # marta vaqt yo'qotdi (flaky frontend testi, flaky fiskal audit
      # testi, 12 tali e2e yiqilishi) — har safar nosozlikni qayta ishlab
      # chiqarishga urinishga to'g'ri keldi, ba'zida umuman qaytmadi.
      # Endi yiqilgan progonning TO'LIQ logi saqlanadi va yo'li chiqariladi.
      mkdir -p "$LOG_PAPKA"
      local saqlangan="${LOG_PAPKA}/${nomi// /-}-${i}-progon.log"
      cp "$log" "$saqlangan"
      echo "  ${FAIL_BELGI} ${nomi} — ${i}-progon: ${xulosa} (chiqish kodi ${rc})"
      local yiqilganlar
      yiqilganlar=$(grep -E '^[[:space:]]*(×|FAIL)[[:space:]]' "$log" | head -n 20 || true)
      if [[ -n "$yiqilganlar" ]]; then
        echo "      yiqilgan testlar:"
        echo "$yiqilganlar" | sed 's/^/      /'
      else
        echo "      oxirgi qatorlar:"
        tail -n 15 "$log" | sed 's/^/      /'
      fi
      echo "      to'liq log: ${saqlangan}"
    else
      echo "  ${OK_BELGI} ${nomi} — ${i}-progon: ${xulosa}"
    fi
    tafsilotlar+=("${i}-progon: ${xulosa}")
    rm -f "$log"
  done
  local vaqt=$((SECONDS - boshlandi))
  if [[ $hammasi_ok -eq 1 ]]; then
    natija_qoshish "$nomi" "OK" "$(IFS='; '; echo "${tafsilotlar[*]}")" "$vaqt"
  else
    natija_qoshish "$nomi" "FAIL" "$(IFS='; '; echo "${tafsilotlar[*]}")" "$vaqt"
  fi
}

# Bir martalik buyruq (statik tahlil, build). $1=nomi $2=papka $3=buyruq
bir_martalik_bosqich() {
  local nomi="$1" papka="$2" buyruq="$3"
  local boshlandi=$SECONDS
  local log
  log="$(mktemp)"
  local rc
  if (cd "$papka" && eval "$buyruq") >"$log" 2>&1; then
    rc=0
  else
    rc=$?
  fi
  local vaqt=$((SECONDS - boshlandi))
  if [[ $rc -eq 0 ]]; then
    echo "  ${OK_BELGI} ${nomi} (${vaqt}s)"
    natija_qoshish "$nomi" "OK" "chiqish kodi 0" "$vaqt"
  else
    echo "  ${FAIL_BELGI} ${nomi} — chiqish kodi ${rc}"
    echo "      oxirgi qatorlar:"
    tail -n 25 "$log" | sed 's/^/      /'
    natija_qoshish "$nomi" "FAIL" "chiqish kodi ${rc}" "$vaqt"
  fi
  rm -f "$log"
}

# =============================================================================
# BOSQICH 1 — STATIK TAHLIL
# =============================================================================
bosqich_sarlavha "1-BOSQICH: Statik tahlil (tsc, lint)"
bir_martalik_bosqich "backend tsc --noEmit" "$BACKEND" "npx tsc --noEmit -p tsconfig.json"
bir_martalik_bosqich "backend lint (oxlint)" "$BACKEND" "npm run lint"
bir_martalik_bosqich "frontend tsc -b" "$FRONTEND" "npx tsc -b"
if grep -q '"lint"' "$FRONTEND/package.json" 2>/dev/null; then
  bir_martalik_bosqich "frontend lint (oxlint)" "$FRONTEND" "npm run lint"
else
  natija_qoshish "frontend lint" "SKIP" "package.json da lint skripti yo'q" 0
  echo "  ${SKIP_BELGI} frontend lint — package.json da skript topilmadi, o'tkazib yuborildi"
fi

# =============================================================================
# TEST DATABASE RESET (before any database-backed test)
# =============================================================================
bosqich_sarlavha "Test bazasini qayta yaratish (binokor_test)"
if [[ $BAZANI_SAQLA -eq 1 ]]; then
  natija_qoshish "test bazasini qayta yaratish" "SKIP" "--bazani-saqla berilgan" 0
  echo "  ${SKIP_BELGI} --bazani-saqla: mavjud binokor_test ishlatiladi"
else
  bir_martalik_bosqich "test bazasini qayta yaratish" "$BACKEND" "ENV_FILE=\"$ENV_FILE\" ../04-database/reset-test-db.sh"
fi

# =============================================================================
# BOSQICH 2 — BACKEND UNIT TESTLAR
# =============================================================================
bosqich_sarlavha "2-BOSQICH: Backend unit testlar (${UNIT_N} marta ketma-ket)"
takrorlab_test_yurgiz "backend unit" "$BACKEND" "npm test" "$UNIT_N"

# =============================================================================
# BOSQICH 3 — BACKEND E2E TESTLAR (faqat binokor_test)
# =============================================================================
bosqich_sarlavha "3-BOSQICH: Backend e2e testlar (${E2E_N} marta ketma-ket, binokor_test)"
if db_mavjud "$DB_NAME_TEST"; then
  takrorlab_test_yurgiz "backend e2e" "$BACKEND" "DB_NAME=${DB_NAME_TEST} npm run test:e2e" "$E2E_N"
else
  echo "  ${FAIL_BELGI} '${DB_NAME_TEST}' bazasi topilmadi — e2e o'tkazib bo'lmaydi"
  natija_qoshish "backend e2e" "FAIL" "'${DB_NAME_TEST}' bazasi mavjud emas" 0
fi

# =============================================================================
# BOSQICH 4 — FRONTEND TESTLAR
# =============================================================================
bosqich_sarlavha "4-BOSQICH: Frontend testlar (${FRONT_N} marta ketma-ket)"
takrorlab_test_yurgiz "frontend vitest" "$FRONTEND" "npx vitest run" "$FRONT_N"

if [[ $TEZ -eq 1 ]]; then
  echo
  echo "${C_YELLOW}--tez rejimi: buildlar, strukturaviy invariantlar va integratsiya o'tkazib yuborildi.${C_RESET}"
else

# =============================================================================
# BOSQICH 5 — BUILDLAR
# =============================================================================
bosqich_sarlavha "5-BOSQICH: Buildlar"
bir_martalik_bosqich "backend build" "$BACKEND" "npm run build"
bir_martalik_bosqich "frontend build" "$FRONTEND" "npm run build"

# =============================================================================
# BOSQICH 6 — STRUKTURAVIY INVARIANTLAR (faqat o'qish, hech narsa yozilmaydi)
# =============================================================================
bosqich_sarlavha "6-BOSQICH: Strukturaviy invariantlar"
STRUKTURA_BOSHLANDI=$SECONDS
STRUKTURA_OK=1
STRUKTURA_TAFSILOT=()

# --- 6.1 store_id ustuni bor jadvallar soni == RLS yoqilgan jadvallar soni ---
if PGPASSWORD="$DB_PASSWORD" psql -h "$DB_HOST" -p "$DB_PORT" -U "$DB_USER" -d "$DB_NAME_MAIN" -tAc "select 1" >/dev/null 2>&1; then
  STORE_ID_JADVALLAR=$(db_sql "$DB_NAME_MAIN" "SELECT table_name FROM information_schema.columns WHERE column_name='store_id' AND table_schema='public' ORDER BY 1")
  RLS_JADVALLAR=$(db_sql "$DB_NAME_MAIN" "SELECT relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='r' AND c.relrowsecurity ORDER BY 1")
  # Istisnolarni store_id ro'yxatidan olib tashlab, RLS ro'yxati bilan solishtiramiz.
  KUTILGAN_RLS="$STORE_ID_JADVALLAR"
  for ist in "${RLS_ISTISNO[@]}"; do
    KUTILGAN_RLS=$(echo "$KUTILGAN_RLS" | grep -vx "$ist" || true)
  done
  # LC_ALL=C — "comm" va "sort" bir xil (bayt) tartibda solishtirishi uchun
  # (aks holda mahalliy til sozlamasida "comm: not in sorted order" ogohlantiradi).
  FARQ_RLS_YO_Q=$(comm -23 <(echo "$KUTILGAN_RLS" | LC_ALL=C sort) <(echo "$RLS_JADVALLAR" | LC_ALL=C sort))
  FARQ_RLS_ORTIQCHA=$(comm -13 <(echo "$KUTILGAN_RLS" | LC_ALL=C sort) <(echo "$RLS_JADVALLAR" | LC_ALL=C sort))
  ISTISNO_MATNI="${RLS_ISTISNO[*]:-}"
  if [[ -z "$ISTISNO_MATNI" ]]; then ISTISNO_MATNI="yoq"; fi
  if [[ -z "$FARQ_RLS_YO_Q" && -z "$FARQ_RLS_ORTIQCHA" ]]; then
    echo "  ${OK_BELGI} store_id/RLS mos (${DB_NAME_MAIN}; istisno: ${ISTISNO_MATNI})"
    STRUKTURA_TAFSILOT+=("store_id/RLS: mos")
  else
    STRUKTURA_OK=0
    echo "  ${FAIL_BELGI} store_id/RLS mos EMAS (${DB_NAME_MAIN})"
    [[ -n "$FARQ_RLS_YO_Q" ]] && echo "      RLS yo'q, lekin store_id bor (istisnoda ko'rsatilmagan): $(echo "$FARQ_RLS_YO_Q" | tr '\n' ' ')"
    [[ -n "$FARQ_RLS_ORTIQCHA" ]] && echo "      RLS yoqilgan, lekin store_id yo'q: $(echo "$FARQ_RLS_ORTIQCHA" | tr '\n' ' ')"
    STRUKTURA_TAFSILOT+=("store_id/RLS: FARQ BOR")
  fi
else
  STRUKTURA_OK=0
  echo "  ${FAIL_BELGI} '${DB_NAME_MAIN}' bazasiga ulanib bo'lmadi — store_id/RLS tekshiruvi o'tkazilmadi"
  STRUKTURA_TAFSILOT+=("store_id/RLS: baza ulanmadi")
fi

# --- 6.2 indekssiz tashqi kalit soni = 0 (ikkala bazada) ---
INDEKSSIZ_FK_SQL="SELECT count(*) FROM pg_constraint c
  JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=ANY(c.conkey)
  WHERE c.contype='f' AND c.connamespace='public'::regnamespace
    AND NOT EXISTS (SELECT 1 FROM pg_index i WHERE i.indrelid=c.conrelid AND a.attnum=i.indkey[0])"
for baza in "$DB_NAME_MAIN" "$DB_NAME_TEST"; do
  if db_mavjud "$baza"; then
    soni=$(db_sql "$baza" "$INDEKSSIZ_FK_SQL")
    if [[ "$soni" == "0" ]]; then
      echo "  ${OK_BELGI} indekssiz tashqi kalit yo'q (${baza})"
      STRUKTURA_TAFSILOT+=("${baza} indekssiz FK: 0")
    else
      STRUKTURA_OK=0
      echo "  ${FAIL_BELGI} indekssiz tashqi kalit topildi (${baza}): ${soni} ta"
      STRUKTURA_TAFSILOT+=("${baza} indekssiz FK: ${soni}")
    fi
  else
    echo "  ${SKIP_BELGI} '${baza}' bazasi mavjud emas — indekssiz FK tekshiruvi o'tkazib yuborildi"
  fi
done

# --- 6.3 test fayllarida .skip(/.only(/xit(/xdescribe( yo'qligi ---
SKIP_TOPILDI=$(grep -rnE '\.skip\(|\.only\(|xit\(|xdescribe\(' \
  "$BACKEND/src" "$BACKEND/test" "$FRONTEND/src" \
  --include='*.spec.ts' --include='*.e2e-spec.ts' \
  --include='*.test.ts' --include='*.test.tsx' 2>/dev/null || true)
if [[ -z "$SKIP_TOPILDI" ]]; then
  echo "  ${OK_BELGI} test fayllarida .skip/.only/xit/xdescribe yo'q"
  STRUKTURA_TAFSILOT+=("skip/only: yo'q")
else
  STRUKTURA_OK=0
  echo "  ${FAIL_BELGI} test fayllarida .skip/.only/xit/xdescribe topildi:"
  echo "$SKIP_TOPILDI" | sed 's/^/      /'
  STRUKTURA_TAFSILOT+=("skip/only: TOPILDI")
fi

# --- 6.4 02-frontend/dist da setupWorker 0 marta (build bosqichidan keyin) ---
if [[ -d "$FRONTEND/dist" ]]; then
  SETUPWORKER_SONI=$(grep -rlc 'setupWorker' "$FRONTEND/dist" 2>/dev/null | awk -F: '{s+=$1} END {print s+0}')
  SETUPWORKER_SONI=$(grep -ro 'setupWorker' "$FRONTEND/dist" 2>/dev/null | wc -l | tr -d ' ')
  if [[ "${SETUPWORKER_SONI:-0}" -eq 0 ]]; then
    echo "  ${OK_BELGI} prod buildda setupWorker (MSW) yo'q"
    STRUKTURA_TAFSILOT+=("dist setupWorker: 0")
  else
    STRUKTURA_OK=0
    echo "  ${FAIL_BELGI} prod buildda setupWorker ${SETUPWORKER_SONI} marta uchradi (MSW mock prodga kirgan)"
    STRUKTURA_TAFSILOT+=("dist setupWorker: ${SETUPWORKER_SONI}")
  fi
else
  echo "  ${SKIP_BELGI} 02-frontend/dist topilmadi — build bosqichi muvaffaqiyatsiz bo'lgandir"
fi

# --- 6.5 migratsiya raqamlari uzluksiz + 01-schema.sql da aks etishi (ogohlantirish) ---
MIGR_RAQAMLAR=$(ls "$DATABASE/sql" | grep -oE '^[0-9]+' | sort -n | uniq)
KUTILGAN_RAQAM=1
BOSHLIQ_BOR=0
for r in $MIGR_RAQAMLAR; do
  r_int=$((10#$r))
  if [[ "$r_int" -ne "$KUTILGAN_RAQAM" ]]; then
    BOSHLIQ_BOR=1
    echo "  ${FAIL_BELGI} migratsiya raqamlarida bo'shliq: ${KUTILGAN_RAQAM} kutilgan edi, ${r_int} topildi"
  fi
  KUTILGAN_RAQAM=$((r_int + 1))
done
if [[ $BOSHLIQ_BOR -eq 0 ]]; then
  echo "  ${OK_BELGI} migratsiya raqamlari uzluksiz (01..$(printf '%02d' $((KUTILGAN_RAQAM - 1))))"
  STRUKTURA_TAFSILOT+=("migratsiya raqamlari: uzluksiz")
else
  STRUKTURA_OK=0
  STRUKTURA_TAFSILOT+=("migratsiya raqamlari: BO'SHLIQ BOR")
fi
# FAIL darajasida (2026-11-24, PRM ko'rigi — ILGARI faqat ogohlantirish edi):
# 04 dan keyingi har bir faylda CREATE TABLE bilan yaratilgan jadval nomi
# 01-schema.sql da ham uchrashi SHART. Bu invariant allaqachon IKKI marta
# buzilgan (avval SXEMA bo'limida, keyin PRM-01..07 commitida — ikkinchisida
# ogohlantirish natijani qizartirmagani uchun e'tibordan chetda qolgan va
# ko'rikgacha yetib keldi). `01-schema.sql` — yagona konsolidatsiyalangan
# toza o'rnatish fayli (HOLAT.md), demak bu bo'shliq = noldan o'rnatish
# haqiqatan BUZUQ, shunchaki "qo'lda tekshiring" emas — qattiq xato.
SXEMA_TOLIQ_OK=1
for f in "$DATABASE"/sql/0[4-9]-*.sql "$DATABASE"/sql/[1-9][0-9]-*.sql; do
  [[ -f "$f" ]] || continue
  for jadval in $(grep -ioE 'CREATE TABLE( IF NOT EXISTS)? [a-z_]+' "$f" 2>/dev/null | awk '{print $NF}'); do
    if ! grep -qiE "CREATE TABLE( IF NOT EXISTS)? ${jadval}\b" "$DATABASE/sql/01-schema.sql" 2>/dev/null; then
      echo "  ${FAIL_BELGI} $(basename "$f") da yaratilgan '${jadval}' jadvali 01-schema.sql da topilmadi — toza o'rnatish buzuq"
      SXEMA_TOLIQ_OK=0
      STRUKTURA_OK=0
    fi
  done
done
if [[ $SXEMA_TOLIQ_OK -eq 1 ]]; then
  STRUKTURA_TAFSILOT+=("01-schema.sql to'liqligi: mos")
else
  STRUKTURA_TAFSILOT+=("01-schema.sql to'liqligi: BO'SHLIQ BOR")
fi

# --- 6.6 ALL_ENTITIES massivi entity fayllari soniga mos ---
ENTITY_FAYL_SONI=$(ls "$BACKEND/src/database/entities"/*.entity.ts 2>/dev/null | wc -l | tr -d ' ')
INDEX_TS="$BACKEND/src/database/entities/index.ts"
if [[ -f "$INDEX_TS" ]]; then
  ALL_ENTITIES_MATN=$(sed -n '/ALL_ENTITIES = \[/,/\];/p' "$INDEX_TS")
  ALL_ENTITIES_SONI=$(echo "$ALL_ENTITIES_MATN" | tr -d '\n' | sed -E 's/.*\[(.*)\].*/\1/' | tr ',' '\n' | sed '/^\s*$/d' | wc -l | tr -d ' ')
else
  ALL_ENTITIES_SONI=0
fi
if [[ "$ENTITY_FAYL_SONI" -eq "$ALL_ENTITIES_SONI" && "$ENTITY_FAYL_SONI" -gt 0 ]]; then
  echo "  ${OK_BELGI} ALL_ENTITIES (${ALL_ENTITIES_SONI}) == entity fayllari soni (${ENTITY_FAYL_SONI})"
  STRUKTURA_TAFSILOT+=("ALL_ENTITIES: ${ALL_ENTITIES_SONI}=${ENTITY_FAYL_SONI}")
else
  STRUKTURA_OK=0
  echo "  ${FAIL_BELGI} ALL_ENTITIES (${ALL_ENTITIES_SONI}) != entity fayllari soni (${ENTITY_FAYL_SONI}) — ro'yxat eskirgan bo'lishi mumkin"
  STRUKTURA_TAFSILOT+=("ALL_ENTITIES: ${ALL_ENTITIES_SONI}!=${ENTITY_FAYL_SONI}")
fi

# --- 6.7 binokor_db qatorlari kutilgan qiymat bilan (FAQAT O'QISH) ---
IFS='/' read -r KUT_PRODUCTS KUT_CUSTOMERS KUT_ORDERS KUT_PAYMENTS <<< "$DB_KUTILGAN"
if db_mavjud "$DB_NAME_MAIN"; then
  REAL_PRODUCTS=$(db_sql "$DB_NAME_MAIN" "SELECT count(*) FROM products")
  REAL_CUSTOMERS=$(db_sql "$DB_NAME_MAIN" "SELECT count(*) FROM customers")
  REAL_ORDERS=$(db_sql "$DB_NAME_MAIN" "SELECT count(*) FROM orders")
  REAL_PAYMENTS=$(db_sql "$DB_NAME_MAIN" "SELECT count(*) FROM payments")
  REAL_QATOR="${REAL_PRODUCTS}/${REAL_CUSTOMERS}/${REAL_ORDERS}/${REAL_PAYMENTS}"
  if [[ "$REAL_QATOR" == "$DB_KUTILGAN" ]]; then
    echo "  ${OK_BELGI} ${DB_NAME_MAIN} qatorlari kutilganidek: ${REAL_QATOR} (products/customers/orders/payments)"
    STRUKTURA_TAFSILOT+=("${DB_NAME_MAIN} qatorlar: ${REAL_QATOR}")
  else
    STRUKTURA_OK=0
    echo "  ${FAIL_BELGI} ${DB_NAME_MAIN} qatorlari mos emas: kutilgan ${DB_KUTILGAN}, haqiqiy ${REAL_QATOR}"
    STRUKTURA_TAFSILOT+=("${DB_NAME_MAIN} qatorlar: kutilgan ${DB_KUTILGAN}, haqiqiy ${REAL_QATOR}")
  fi
else
  STRUKTURA_OK=0
  echo "  ${FAIL_BELGI} '${DB_NAME_MAIN}' bazasi mavjud emas — qator soni tekshirilmadi"
fi

STRUKTURA_VAQT=$((SECONDS - STRUKTURA_BOSHLANDI))
if [[ $STRUKTURA_OK -eq 1 ]]; then
  natija_qoshish "strukturaviy invariantlar" "OK" "$(IFS='; '; echo "${STRUKTURA_TAFSILOT[*]}")" "$STRUKTURA_VAQT"
else
  natija_qoshish "strukturaviy invariantlar" "FAIL" "$(IFS='; '; echo "${STRUKTURA_TAFSILOT[*]}")" "$STRUKTURA_VAQT"
fi

# =============================================================================
# BOSQICH 7 — INTEGRATSIYA SKRIPTI (ixtiyoriy, --integratsiya bilan)
# =============================================================================
if [[ $INTEGRATSIYA -eq 1 ]]; then
  bosqich_sarlavha "7-BOSQICH: Integratsiya skripti (${INTEGRATSIYA_N} marta, binokor_test)"
  if ! db_mavjud "$DB_NAME_TEST"; then
    echo "  ${FAIL_BELGI} '${DB_NAME_TEST}' bazasi topilmadi — integratsiya o'tkazib bo'lmaydi"
    natija_qoshish "integratsiya skripti" "FAIL" "'${DB_NAME_TEST}' mavjud emas" 0
  elif (exec 3<>/dev/tcp/127.0.0.1/3000) 2>/dev/null; then
    # Another server on the port would receive the script's writes, possibly into
    # the real database, while the one started here fails to bind.
    echo "  ${FAIL_BELGI} 3000-port band — ishlab turgan serverni to'xtating"
    natija_qoshish "integratsiya skripti" "FAIL" "3000-port band" 0
  elif ! command -v python3 >/dev/null 2>&1; then
    echo "  ${FAIL_BELGI} python3 topilmadi"
    natija_qoshish "integratsiya skripti" "FAIL" "python3 yo'q" 0
  elif ! python3 "$DATABASE/testlar/test_db_guard.py" >/tmp/tekshiruvlar-guard.$$.log 2>&1; then
    # The script's refusal to write into a non-test database must itself be proven before it runs.
    echo "  ${FAIL_BELGI} integratsiya skripti himoyasi (test_db_guard.py) yiqildi"
    tail -n 15 /tmp/tekshiruvlar-guard.$$.log | sed 's/^/      /'
    natija_qoshish "integratsiya skripti" "FAIL" "test_db_guard.py yiqildi" 0
  else
    INTEG_BOSHLANDI=$SECONDS
    ( cd "$BACKEND" && npm run build ) >/tmp/tekshiruvlar-integ-build.$$.log 2>&1
    BUILD_RC=$?
    if [[ $BUILD_RC -ne 0 ]]; then
      echo "  ${FAIL_BELGI} backend build (integratsiya uchun) muvaffaqiyatsiz"
      tail -n 20 /tmp/tekshiruvlar-integ-build.$$.log | sed 's/^/      /'
      natija_qoshish "integratsiya skripti" "FAIL" "backend build muvaffaqiyatsiz" "$((SECONDS - INTEG_BOSHLANDI))"
    else
      # The script expects demo data, and the test database is recreated empty.
      # `DB_NAME` set here takes precedence over the env file.
      if ! ( cd "$BACKEND" && DB_NAME="$DB_NAME_TEST" node --env-file=.env dist/database/seed.js --force --wipe="$DB_NAME_TEST" ) \
          >/tmp/tekshiruvlar-integ-seed.$$.log 2>&1; then
        echo "  ${FAIL_BELGI} ${DB_NAME_TEST} ni demo ma'lumot bilan to'ldirib bo'lmadi"
        tail -n 15 /tmp/tekshiruvlar-integ-seed.$$.log | sed 's/^/      /'
      fi
      SERVER_LOG="$(mktemp)"
      SERVER_PID=""
      tozala_server() {
        if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
          kill "$SERVER_PID" 2>/dev/null
          wait "$SERVER_PID" 2>/dev/null
        fi
        rm -f "$SERVER_LOG"
      }
      trap tozala_server EXIT INT TERM

      ( cd "$BACKEND" && \
        DB_NAME="$DB_NAME_TEST" THROTTLE_LIMIT=100000 AUTH_THROTTLE_LIMIT=100000 \
        node --env-file=.env dist/main.js ) >"$SERVER_LOG" 2>&1 &
      SERVER_PID=$!

      TAYYOR=0
      for _ in $(seq 1 30); do
        if curl -s -o /dev/null "http://localhost:3000/api/v1/auth/me" 2>/dev/null; then
          TAYYOR=1; break
        fi
        if ! kill -0 "$SERVER_PID" 2>/dev/null; then break; fi
        sleep 1
      done

      if [[ $TAYYOR -eq 0 ]]; then
        echo "  ${FAIL_BELGI} backend binokor_test da ko'tarilmadi (30s kutildi)"
        echo "      server log:"
        tail -n 25 "$SERVER_LOG" | sed 's/^/      /'
        natija_qoshish "integratsiya skripti" "FAIL" "server ko'tarilmadi" "$((SECONDS - INTEG_BOSHLANDI))"
      else
        INTEG_OK=1
        INTEG_TAFSILOT=()
        for ((i = 1; i <= INTEGRATSIYA_N; i++)); do
          INTEG_OUT="$(mktemp)"
          if PGPASSWORD="$DB_PASSWORD" PG_DB="$DB_NAME_TEST" python3 "$DATABASE/testlar/integratsiya-test.py" >"$INTEG_OUT" 2>&1; then
            RC_I=0
          else
            RC_I=$?
          fi
          NATIJA_QATORI=$(grep -E 'NATIJA:' "$INTEG_OUT" | tail -1)
          if [[ $RC_I -eq 0 ]]; then
            echo "  ${OK_BELGI} integratsiya — ${i}-progon: ${NATIJA_QATORI:-natija topilmadi}"
          else
            INTEG_OK=0
            echo "  ${FAIL_BELGI} integratsiya — ${i}-progon: ${NATIJA_QATORI:-natija topilmadi} (chiqish kodi ${RC_I})"
            # Keep the full output: the failed checks are printed far above the tail.
            mkdir -p "$LOG_PAPKA"
            cp "$INTEG_OUT" "${LOG_PAPKA}/integratsiya-${i}-progon.log"
            grep -A 2 '✗' "$INTEG_OUT" | head -n 30 | sed 's/^/      /'
            echo "      to'liq log: ${LOG_PAPKA}/integratsiya-${i}-progon.log"
          fi
          INTEG_TAFSILOT+=("${i}-progon: ${NATIJA_QATORI:-?}")
          rm -f "$INTEG_OUT"
        done
        if [[ $INTEG_OK -eq 1 ]]; then
          natija_qoshish "integratsiya skripti" "OK" "$(IFS='; '; echo "${INTEG_TAFSILOT[*]}")" "$((SECONDS - INTEG_BOSHLANDI))"
        else
          natija_qoshish "integratsiya skripti" "FAIL" "$(IFS='; '; echo "${INTEG_TAFSILOT[*]}")" "$((SECONDS - INTEG_BOSHLANDI))"
        fi
      fi
      tozala_server
      trap - EXIT INT TERM
    fi
    rm -f /tmp/tekshiruvlar-integ-build.$$.log
  fi
else
  natija_qoshish "integratsiya skripti" "SKIP" "--integratsiya bermadingiz" 0
fi

fi # [[ $TEZ -eq 1 ]] ... else ... fi

# =============================================================================
# YAKUNIY XULOSA
# =============================================================================
echo
echo "${C_BOLD}══════════════════════════════════════════════════════════${C_RESET}"
echo "${C_BOLD} YAKUNIY NATIJA JADVALI${C_RESET}"
echo "${C_BOLD}══════════════════════════════════════════════════════════${C_RESET}"
printf "%-3s %-30s %-10s %-8s\n" "" "Bosqich" "Holat" "Vaqt(s)"
UMUMIY_OK=1
for i in "${!STAGE_NOMI[@]}"; do
  holat="${STAGE_HOLAT[$i]}"
  case "$holat" in
    OK) belgi="$OK_BELGI" ;;
    FAIL) belgi="$FAIL_BELGI"; UMUMIY_OK=0 ;;
    SKIP) belgi="$SKIP_BELGI" ;;
  esac
  printf "%-3b %-30s %-10s %-8s\n" "$belgi" "${STAGE_NOMI[$i]}" "$holat" "${STAGE_VAQT[$i]}"
done
echo "${C_BOLD}──────────────────────────────────────────────────────────${C_RESET}"

if [[ ${#OGOHLANTIRISHLAR[@]} -gt 0 ]]; then
  echo
  echo "${C_YELLOW}${C_BOLD}Ogohlantirishlar (natijaga ta'sir qilmaydi, qo'lda ko'rib chiqing):${C_RESET}"
  for o in "${OGOHLANTIRISHLAR[@]}"; do
    echo "  ${WARN_BELGI} $o"
  done
fi

echo
if [[ $UMUMIY_OK -eq 1 ]]; then
  echo "${C_GREEN}${C_BOLD}UMUMIY NATIJA: PASS ✅${C_RESET}"
else
  echo "${C_RED}${C_BOLD}UMUMIY NATIJA: FAIL ❌${C_RESET}"
fi

# JSON hisobot (ixtiyoriy)
if [[ -n "$JSON_OUT" ]]; then
  json_qochir() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
  {
    echo "{"
    echo "  \"sana\": \"$(date -Iseconds)\","
    echo "  \"umumiy\": \"$([[ $UMUMIY_OK -eq 1 ]] && echo PASS || echo FAIL)\","
    echo "  \"bosqichlar\": ["
    for i in "${!STAGE_NOMI[@]}"; do
      sep=","; [[ $i -eq $((${#STAGE_NOMI[@]} - 1)) ]] && sep=""
      printf '    {"nomi": "%s", "holat": "%s", "tafsilot": "%s", "vaqt_s": %s}%s\n' \
        "$(json_qochir "${STAGE_NOMI[$i]}")" "${STAGE_HOLAT[$i]}" \
        "$(json_qochir "${STAGE_TAFSILOT[$i]}")" "${STAGE_VAQT[$i]}" "$sep"
    done
    echo "  ]"
    echo "}"
  } > "$JSON_OUT"
  echo
  echo "JSON hisobot yozildi: $JSON_OUT"
fi

[[ $UMUMIY_OK -eq 1 ]] && exit 0 || exit 1
