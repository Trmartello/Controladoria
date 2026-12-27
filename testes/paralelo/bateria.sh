#!/usr/bin/env bash
# A bateria inteira (telas + suítes PHP) em ~6 minutos, em vez de ~25: quatro partes ao mesmo tempo, cada uma com o
# próprio servidor e o próprio banco. Roda numa `git worktree` congelada no commit, e não toca no banco local.
#
#   testes/paralelo/bateria.sh [commit]          (SAIDA=/pasta guarda os logs; padrão: pasta temporária)
#
# Pede o MariaDB local de pé (`Rodando localmente`, no CLAUDE.md), com o banco `planejamento` limpo: ele é copiado.
set -uo pipefail
REPO=$(cd "$(dirname "$0")/../.." && pwd); COMMIT=${1:-HEAD}; SAIDA=${SAIDA:-$(mktemp -d)}; mkdir -p "$SAIDA"
SOCK=${SOCK:-/tmp/ccm.sock}; sql() { mysql --socket="$SOCK" -uroot "$@"; }
export DB_HOST=127.0.0.1 DB_PORT=${DB_PORT:-33061} DB_USER=app DB_PASS=app
ARV="$SAIDA/arvore"
limpar() { git -C "$REPO" worktree remove --force "$ARV" 2>/dev/null; for b in desk1 desk2 cel php; do sql -e "DROP DATABASE IF EXISTS ccm_t_$b"; done; }
trap limpar EXIT
git -C "$REPO" worktree add -q --detach "$ARV" "$COMMIT" || exit 2
python3 "$ARV/testes/paralelo/partir.py" "$ARV" || exit 2
mysqldump --socket="$SOCK" -uroot planejamento > "$SAIDA/base.sql" || exit 2
# A Receita 1.1 da Pecuária nasce na migração com centavos (731.798.724,64) e as provas esperam o valor inteiro, que é
# como ela fica depois de passar pela tela: sem isto, `cenario.php` reprova num banco recém-criado.
echo "UPDATE projecao_valor SET valor = ROUND(valor) WHERE entrada = 'VALOR';" >> "$SAIDA/base.sql"

parte() {
  local n=$1 porta=$2 i; i=$(date +%s)
  export DB_NAME=ccm_t_$n APP_URL=http://127.0.0.1:$porta
  sql -e "DROP DATABASE IF EXISTS $DB_NAME; CREATE DATABASE $DB_NAME CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci; GRANT ALL ON $DB_NAME.* TO 'app'@'127.0.0.1'"
  sql "$DB_NAME" < "$SAIDA/base.sql"
  cd "$ARV" || return
  SALA_AUSENTE_SEG=6 php -S 127.0.0.1:"$porta" -t "$ARV/public" "$ARV/public/index.php" > "$SAIDA/servidor_$n.log" 2>&1 &
  local srv=$!; sleep 2
  if [ "$n" = php ]; then
    local q=0 f=0 saida rc
    for t in testes/*.php; do
      q=$((q + 1)); saida=$(php "$t" 2>&1); rc=$?
      if [ $rc -ne 0 ]; then f=$((f + 1)); echo "FALHOU $t (saída $rc)"; grep -E "✗|Fatal" <<< "$saida"; fi
      grep -q "pulada" <<< "$saida" && echo "PULADA $t"
    done > "$SAIDA/php.log" 2>&1
    echo "suites $q falhas $f" >> "$SAIDA/php.log"
  else
    timeout 900 node "testes/_$n.js" > "$SAIDA/$n.log" 2>&1; echo "saida $?" >> "$SAIDA/$n.log"
  fi
  echo "$n: $(($(date +%s) - i))s"; kill $srv
}
parte desk1 8111 & parte desk2 8112 & parte cel 8113 & parte php 8114 & wait
# A saída 1 das telas vem dos avisos 4xx esperados: o que vale é nenhum ✗ e o "passaram" das três.
for n in desk1 desk2 cel; do echo "== $n"; grep -E "passaram|FALHARAM|^ERRO|^saida" "$SAIDA/$n.log"; grep -E "^\s*✗" "$SAIDA/$n.log" | cut -c1-600; done
echo "== php"; cat "$SAIDA/php.log"; echo "logs: $SAIDA"
