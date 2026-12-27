"""Corta `testes/sistema.js` em três partes independentes para rodar ao mesmo tempo (ver `bateria.sh`).

Cada parte tem o próprio navegador, servidor e banco. O corte é pelo `main` do arquivo, em pontos onde nada
passa de um lado para o outro; no fim, confere que TODA linha com prova do main está em exatamente uma parte.

    python3 testes/paralelo/partir.py [raiz do repositório]
"""
import re
import sys

raiz = sys.argv[1] if len(sys.argv) > 1 else '.'
s = open(f'{raiz}/testes/sistema.js').read()
i = s.index('\n(async () => {\n  const { chromium } = playwright();')
corpo, main = s[:i + 1], s[i + 1:]


def ponto(marca):
    assert main.count(marca) == 1, (marca, main.count(marca))
    return main.index(marca)


entrada = ponto("  await provasAtalhoCadastros(page, 'desktop');\n")
corte1 = ponto("  const receitaPecuaria = await")
corte2 = ponto("  const ctxM = await browser.newContext(")
fim = ponto("  await browser.close();\n")
abre = main[:entrada]
so_navegador = main[:main.index('  // `reducedMotion` é obrigatório')]
partes = {
    'desk1': (abre, main[entrada:corte1]),
    'desk2': (abre, main[corte1:corte2]),
    'cel': (so_navegador, main[corte2:fim]),
}
for nome, (antes, meio) in partes.items():
    open(f'{raiz}/testes/_{nome}.js', 'w').write(corpo + antes + meio + main[fim:])

provas = lambda t: re.findall(r'\bprovas\w+\(', t)
juntas = [p for _, meio in partes.values() for p in provas(meio)]
assert juntas == provas(main), 'uma prova do main ficou fora das partes, ou entrou em duas'
print(f'{len(juntas)} provas do main, todas em uma parte')
