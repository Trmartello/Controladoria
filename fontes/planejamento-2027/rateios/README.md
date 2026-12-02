# Rateios do planejamento 2027 — planilhas de origem

Planilhas enviadas pela controladoria em 24/11/2026, guardadas aqui por pedido do
cliente (2026-11-25: "pode salvar as planilhas no repositório"). A cópia de
trabalho fica em `V:\Controladoria\003 - FP&A\5 - PLANEJAMENTO ORCAMENTARIO\PLANEJAMENTO - 2027\1 - CENTRO DE CUSTOS\RATEIOS IA`.

| Planilha | Linha da DRE | Carga gerada | Gerador |
|---|---|---|---|
| `Rateio Corporativo 2027.xlsm` (coluna Saldo, por mês) | 16.1 Rateio Corporativo Administrativo | `database/rateio_adm_2027.php` | `scripts/gerar_rateio.py` |
| `critério de rateios Corp Administrativo.xlsx` | 16.1: as contas do critério | `Projecao::CRITERIO_RATEIO_ADM` (no código) | — |
| `Rateio Corporativo Negocios 2027.xlsm` (coluna Saldo) + `Critérios de rateios.xlsx` | 14.3 Rateio Corporativo Negócio | `database/rateio_negocios_2027.php` | `scripts/gerar_rateio_neg.py` |
| `Rateio_Financeiro - site planejamento.xlsx` | 14.2 Rateio Financeiro | `database/rateio_financeiro_2027.php` | `scripts/gerar_rateio_fin.py` |

Para regerar uma carga depois de uma planilha nova (precisa de `pip install openpyxl`):

```bash
cd fontes/planejamento-2027/rateios
python3 scripts/gerar_rateio.py "Rateio Corporativo 2027.xlsm" ../../../database/rateio_adm_2027.php
python3 scripts/gerar_rateio_neg.py "Rateio Corporativo Negocios 2027.xlsm" "Critérios de rateios.xlsx" ../../../database/rateio_negocios_2027.php
python3 scripts/gerar_rateio_fin.py "Rateio_Financeiro - site planejamento.xlsx" ../../../database/rateio_financeiro_2027.php
```

Em 25/11/2026 os três geradores, rodados sobre estas planilhas, reproduziram as
cargas do repositório byte a byte. Depois de regerar, rode
`testes/rateio_adm.php`, `testes/rateio_negocios.php` e
`testes/rateio_financeiro.php`, que conferem os totais contra a planilha.

Atualizações: em 25/11/2026 o cliente mandou o `Rateio Corporativo ADM 2027.xlsm`, que
substituiu o `Rateio Corporativo 2027.xlsm` (mesmo nome aqui, para o gerador e as provas):
total de −R$ 59.011.744,41 para −R$ 37.735.231,41 (créditos na 5205 Contabilidade, mais
Marketing na 5162). Ainda em 25/11 veio uma 2ª versão, já pronta pela controladoria, sem as
colunas de débito e crédito (o Saldo passou da coluna K para a I; o gerador lê pelo nome do
cabeçalho): total −R$ 37.014.037,33, guardada no mesmo nome. No mesmo dia o `Rateio Corporativo Negocios 2027.xlsm` chegou de novo,
idêntico ao guardado; o 5163 CENTRAL DE COMPRAS continua fora (decisão do cliente).
Depois veio a versão de 25/11 do `Rateio Corporativo Negocios 2027.xlsm` (−R$ 37.678.709,77):
sem o 5163 e sem o 5112 GERÊNCIA SUINOCULTURA, com pequenos acréscimos em 15 centros. Ela
substituiu a guardada, no mesmo nome.
Em 27/11/2026 veio a versão seguinte (−R$ 36.944.068,77; R$ 734.641,00 a menos), com os
mesmos 26 centros e as mesmas regras; mudaram seis: 5151 (−1.897.205,21 → −1.051.745,21),
5152 (−9.097.257,26 → −9.027.257,26), 5192 (−11.631.238,71 → −11.431.135,71), 5196
(−1.448.522,82 → −1.443.118,82), 5224 Tecnoeste (−730.675,46 → −470.001,46) e 5232
Tecnorte (−206.255,00 → −853.255,00). Também substituiu a guardada, no mesmo nome.
No mesmo dia (27/11) veio o `Rateio Corporativo ADM 2027.xlsm` novo, guardado como
`Rateio Corporativo 2027.xlsm`: −R$ 36.619.882,83 (R$ 394.154,50 a menos), mesmos 43 centros e
mesma regra; mudaram 14, os maiores 5237 Infraestrutura e Expansão (−2.399.143,00 →
−2.117.143,00), 5160 Logística e Transporte (−1.380.405,38 → −1.491.401,74), 5209 Secretaria
(−722.115,96 → −648.765,96) e 5207 Recursos Humanos (−1.664.024,53 → −1.615.254,53).

Em 30/11/2026 vieram as duas de novo, guardadas nos mesmos nomes. **ADM** (`Rateio Corporativo 2027.xlsm`):
−R$ 36.179.655,97 (R$ 440.226,86 a menos), mesmos 43 centros; mudaram 22, os maiores 5200 Direção Geral
(−4.691.694,72 → −4.586.861,34), 5206 TI (−13.976.794,45 → −13.914.975,79), 5205 Contabilidade (3.460.349,87 →
3.510.012,71) e 5230 Ambiental (−566.346,15 → −616.576,21). **Negócios** (`Rateio Corporativo Negocios 2027.xlsm`):
−R$ 37.183.765,31, 28 centros — voltaram o 5112 GERÊNCIA SUINOCULTURA (−709.721,44; regra da planilha de critérios:
Pecuária, critério 3) e o 5163 CENTRAL DE COMPRAS (−116.424), que por decisão do cliente ("Critério 8, para o 5163,
utilizar o critério 8 distribuindo para agropecuária e supermercado") entra pelo critério 8, Agro e Super, todas as
filiais (`DECISOES` no `scripts/gerar_rateio_neg.py`); 15 centros caíram R$ 586.448,58, os maiores 5192 Engenheiros
Agrônomos (−11.431.135,71 → −11.250.659,79) e 5109 Gerência Cereais (−587.597,50 → −504.118,32).
Ainda em 30/11 veio a 2ª versão das duas, também guardada nos mesmos nomes, com os mesmos centros e as mesmas
regras (o 5163 segue pelo critério 8). **ADM**: −R$ 36.026.455,97 (R$ 153.200,00 a menos); 22 centros caíram, os
maiores 5206 TI (+27.600), 5204 Financeiro (+24.000), 5205 Contabilidade (crédito +22.800) e 5207 Recursos Humanos
(+14.400). **Negócios**: −R$ 37.010.465,31 (R$ 173.300,00 a menos); 18 centros caíram, os maiores 5170 Mercado-Geral
(+50.600), 5192 Engenheiros Agrônomos (+46.080) e 5152 Agropecuária Geral (+33.430); o 5112 ficou em −708.521,44.
Em 02/12/2026 veio de novo só o `Rateio Corporativo Negocios 2027.xlsm`, guardado no mesmo nome: −R$ 37.525.093,31
(R$ 514.628,00 a mais), mesmos 28 centros e regras; mudou só o 5151 Agropecuária Compra/Venda (−1.016.910,23 →
−1.531.538,23), que vai inteiro à Agropecuária.
Ainda em 02/12 veio o `Rateio Corporativo ADM 2027.xlsm`, guardado como `Rateio Corporativo 2027.xlsm`:
−R$ 36.055.664,44 (R$ 29.208,47 a mais), mesmos 43 centros e regra; mudou só o 5203 Diretoria Administrativa
(−1.385.713,11 → −1.414.921,58, em novembro), distribuído pelo critério ao vivo.

A linha 14.1 (Rateio Matriz/Central) não tem planilha: vale zero no planejado
(ver o CLAUDE.md).
