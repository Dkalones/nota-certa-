import { lerTextoDaImagem } from "@/lib/ocrNota";
import { interpretarTexto, qualidade } from "@/lib/parseNota";

/**
 * Segunda leitura de segurança: executa passadas com orientação, correção de
 * inclinação, remoção de sombras e binarização adaptativa. Usa o mesmo parser
 * já validado pelo Nota Certa para manter o formato dos dados compatível.
 */
export async function lerNotaLocal(file, aoProgredir) {
  const { leituras } = await lerTextoDaImagem(file, aoProgredir);
  const interpretacoes = leituras.map((leitura) => ({
    ...leitura,
    nota: interpretarTexto(leitura.texto),
  }));
  interpretacoes.sort((a, b) => {
    const diferenca = qualidade(b.nota) - qualidade(a.nota);
    return diferenca || b.pontos - a.pontos;
  });
  const melhor = interpretacoes[0];
  return {
    nota: melhor?.nota || null,
    interpretacoes,
    leituras,
    texto: melhor?.texto || "",
    confianca: melhor ? Math.min(1, melhor.pontos / 100) : 0,
  };
}
