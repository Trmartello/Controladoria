<?php

namespace App\Services;

/**
 * Escreve um .xlsx de verdade sem dependência nenhuma (a imagem de produção não tem a extensão `zip`, só `zlib`).
 *
 * Tudo que é texto vai como TEXTO (`inlineStr`): o que alguém digitou começando com "=" aparece como foi digitado e
 * nunca vira fórmula. Data vira data e número vira número, para o filtro e a soma do Excel funcionarem.
 */
class Planilha
{
    /** Estilos das células (posição em `cellXfs`). */
    private const ESTILO = ['texto' => 1, 'data' => 2, 'inteiro' => 3, 'valor' => 4, 'pct' => 5, 'ano' => 12];
    private const CABECALHO = 6;
    private const TITULO = 7;
    private const TOTAL = ['texto' => 8, 'data' => 8, 'inteiro' => 9, 'valor' => 10, 'pct' => 11, 'ano' => 8];

    /**
     * @param array<int, array{nome: string, titulo: string, colunas: array<int, array{0: string, 1: string, 2: int}>,
     *        linhas: array<int, array<int, mixed>>, total?: array<int, mixed>}> $abas
     *        coluna = [cabeçalho, tipo (texto|data|inteiro|valor|pct|ano), largura]
     */
    public static function xlsx(array $abas): string
    {
        $nomes = self::nomes(array_column($abas, 'nome'));
        $arq = [];
        $tipos = $folhas = $rels = $filtros = '';
        foreach ($abas as $i => $aba) {
            $n = $i + 1;
            [$xml, $area] = self::aba($aba);
            $arq["xl/worksheets/sheet{$n}.xml"] = $xml;
            $tipos .= "<Override PartName=\"/xl/worksheets/sheet{$n}.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
            $folhas .= '<sheet name="' . self::esc($nomes[$i]) . "\" sheetId=\"{$n}\" r:id=\"rId{$n}\"/>";
            $rels .= "<Relationship Id=\"rId{$n}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet{$n}.xml\"/>";
            $ref = "'" . str_replace("'", "''", $nomes[$i]) . "'!";
            $filtros .= "<definedName name=\"_xlnm._FilterDatabase\" localSheetId=\"{$i}\" hidden=\"1\">" . self::esc($ref . $area) . '</definedName>';
            $filtros .= "<definedName name=\"_xlnm.Print_Titles\" localSheetId=\"{$i}\">" . self::esc($ref . '$2:$2') . '</definedName>';
        }
        $cab = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
        $estilosId = count($abas) + 1;
        $arq = [
            '[Content_Types].xml' => $cab . '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
                . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
                . '<Default Extension="xml" ContentType="application/xml"/>'
                . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
                . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                . $tipos . '</Types>',
            '_rels/.rels' => $cab . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                . '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
            'xl/workbook.xml' => $cab . '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
                . 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' . $folhas
                . '</sheets><definedNames>' . $filtros . '</definedNames></workbook>',
            'xl/_rels/workbook.xml.rels' => $cab . '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' . $rels
                . "<Relationship Id=\"rId{$estilosId}\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>",
            'xl/styles.xml' => $cab . self::estilos(),
        ] + $arq;
        return self::zip($arq);
    }

    /** @return array{0: string, 1: string} o XML da aba e a área do filtro */
    private static function aba(array $aba): array
    {
        $cols = $aba['colunas'];
        $ultima = self::letra(count($cols));
        $larguras = '';
        $linha2 = '';
        foreach ($cols as $c => [$rotulo, , $largura]) {
            $n = $c + 1;
            $larguras .= "<col min=\"{$n}\" max=\"{$n}\" width=\"{$largura}\" customWidth=\"1\"/>";
            $linha2 .= self::celula(self::letra($n) . '2', $rotulo, 'texto', self::CABECALHO);
        }
        $corpo = '<row r="1" ht="24" customHeight="1">' . self::celula('A1', $aba['titulo'], 'texto', self::TITULO) . '</row>'
            . '<row r="2" ht="30" customHeight="1">' . $linha2 . '</row>';
        $r = 2;
        foreach ($aba['linhas'] as $l) {
            $corpo .= self::linha(++$r, $l, $cols, self::ESTILO);
        }
        $area = "\$A\$2:\${$ultima}\${$r}";
        if (isset($aba['total'])) {
            $corpo .= self::linha($r + 1, $aba['total'], $cols, self::TOTAL);
        }
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            . '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>'
            . '<sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="2" topLeftCell="A3" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'
            . "<cols>{$larguras}</cols><sheetData>{$corpo}</sheetData>"
            . '<autoFilter ref="' . str_replace('$', '', $area) . '"/>'
            . '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/>'
            . '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
        return [$xml, $area];
    }

    private static function linha(int $r, array $valores, array $cols, array $estilos): string
    {
        $h = "<row r=\"{$r}\">";
        foreach ($cols as $c => [, $tipo]) {
            $h .= self::celula(self::letra($c + 1) . $r, $valores[$c] ?? null, $tipo, $estilos[$tipo]);
        }
        return $h . '</row>';
    }

    private static function celula(string $ref, mixed $v, string $tipo, int $estilo): string
    {
        if ($v === null || $v === '') {
            return "<c r=\"{$ref}\" s=\"{$estilo}\"/>";
        }
        if ($tipo === 'data' && preg_match('/^(\d{4})-(\d{2})-(\d{2})/', (string)$v, $m)) {
            // Dia de série do Excel: 25569 = 1970-01-01
            return "<c r=\"{$ref}\" s=\"{$estilo}\"><v>" . (intdiv(gmmktime(0, 0, 0, (int)$m[2], (int)$m[3], (int)$m[1]), 86400) + 25569) . '</v></c>';
        }
        if ($tipo !== 'texto' && $tipo !== 'data' && is_numeric($v)) {
            return "<c r=\"{$ref}\" s=\"{$estilo}\"><v>" . (0 + $v) . '</v></c>';
        }
        return "<c r=\"{$ref}\" s=\"{$estilo}\" t=\"inlineStr\"><is><t xml:space=\"preserve\">"
            . self::esc(mb_substr((string)$v, 0, 32000)) . '</t></is></c>';
    }

    /** Escapa e tira os caracteres de controle que o XML não aceita (um só deles faz o Excel recusar o arquivo). */
    private static function esc(string $s): string
    {
        $s = preg_replace('/[^\x{9}\x{A}\x{20}-\x{D7FF}\x{E000}-\x{FFFD}\x{10000}-\x{10FFFF}]/u', '', str_replace("\r", '', mb_scrub($s, 'UTF-8')));
        return htmlspecialchars((string)$s, ENT_QUOTES | ENT_XML1, 'UTF-8');
    }

    private static function letra(int $n): string
    {
        $s = '';
        while ($n > 0) {
            $s = chr(65 + ($n - 1) % 26) . $s;
            $n = intdiv($n - 1, 26);
        }
        return $s;
    }

    /** Nome de aba: até 31 letras, sem `[]:*?/\`, sem repetir. */
    private static function nomes(array $nomes): array
    {
        $usados = [];
        foreach ($nomes as $i => $nome) {
            $base = trim(mb_substr(trim(preg_replace('/[\[\]:*?\/\\\\]/u', ' ', $nome)), 0, 31), "' ") ?: 'Aba';
            $final = $base;
            for ($k = 2; isset($usados[mb_strtolower($final)]); $k++) {
                $final = mb_substr($base, 0, 30 - strlen(" {$k}")) . " {$k}";
            }
            $usados[mb_strtolower($final)] = true;
            $nomes[$i] = $final;
        }
        return $nomes;
    }

    private static function estilos(): string
    {
        $xf = static fn(int $num, int $fonte, int $fundo, int $borda, string $alinha): string =>
            "<xf numFmtId=\"{$num}\" fontId=\"{$fonte}\" fillId=\"{$fundo}\" borderId=\"{$borda}\" xfId=\"0\" applyNumberFormat=\"1\" "
            . "applyFont=\"1\" applyFill=\"1\" applyBorder=\"1\" applyAlignment=\"1\"><alignment vertical=\"top\" {$alinha}/></xf>";
        $lado = static fn(string $l): string => "<{$l} style=\"thin\"><color rgb=\"FFCCD6D1\"/></{$l}>";
        return '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
            . '<numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="0&quot;%&quot;"/></numFmts>'
            . '<fonts count="4"><font><sz val="11"/><name val="Calibri"/></font>'
            . '<font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>'
            . '<font><b/><sz val="14"/><color rgb="FF0B4D2B"/><name val="Calibri"/></font>'
            . '<font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
            . '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>'
            . '<fill><patternFill patternType="solid"><fgColor rgb="FF0B4D2B"/></patternFill></fill>'
            . '<fill><patternFill patternType="solid"><fgColor rgb="FFE4EDE8"/></patternFill></fill></fills>'
            . '<borders count="2"><border/><border>' . $lado('left') . $lado('right') . $lado('top') . $lado('bottom') . '</border></borders>'
            . '<cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="13"><xf/>'
            . $xf(0, 0, 0, 1, 'wrapText="1"') . $xf(164, 0, 0, 1, 'horizontal="center"') . $xf(3, 0, 0, 1, 'horizontal="right"')
            . $xf(4, 0, 0, 1, 'horizontal="right"') . $xf(165, 0, 0, 1, 'horizontal="right"')
            . $xf(0, 1, 2, 1, 'horizontal="center" wrapText="1"') . $xf(0, 2, 0, 0, '')
            . $xf(0, 3, 3, 1, '') . $xf(3, 3, 3, 1, 'horizontal="right"') . $xf(4, 3, 3, 1, 'horizontal="right"') . $xf(165, 3, 3, 1, 'horizontal="right"') . $xf(1, 0, 0, 1, 'horizontal="center"')
            . '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
    }

    /** O pacote ZIP do .xlsx, na mão: cabeçalho local + dado, diretório central e fim. */
    private static function zip(array $arquivos): string
    {
        $dados = $central = '';
        [$hora, $dia] = [(int)date('H') << 11 | (int)date('i') << 5, ((int)date('Y') - 1980) << 9 | (int)date('n') << 5 | (int)date('j')];
        foreach ($arquivos as $nome => $conteudo) {
            $z = gzdeflate($conteudo, 6);
            $meta = pack('vvvvvVVVvv', 20, 0x0800, 8, $hora, $dia, crc32($conteudo), strlen($z), strlen($conteudo), strlen($nome), 0);
            $central .= "PK\x01\x02" . pack('v', 20) . $meta . pack('vvvVV', 0, 0, 0, 0, strlen($dados)) . $nome;
            $dados .= "PK\x03\x04" . $meta . $nome . $z;
        }
        $n = count($arquivos);
        return $dados . $central . "PK\x05\x06" . pack('vvvvVVv', 0, 0, $n, $n, strlen($central), strlen($dados), 0);
    }
}
