import { err, ok, type Result } from '../domain/result'

/**
 * Local sentence embeddings for Approved Claim matching. MiniMax's /v1/embeddings is not OpenAI-compatible
 * (it takes `texts` and `type`, not `input`) and lists no embedding model, so the AI module can't reach it;
 * a small local model runs instead. The model downloads once (~25 MB) into the transformers.js cache.
 */
export const EMBEDDING_MODEL = 'Xenova/all-MiniLM-L6-v2'

type FeatureExtractor = (
  texts: string[],
  options: { pooling: 'mean'; normalize: true },
) => Promise<{ tolist(): number[][] }>

let extractor: Promise<FeatureExtractor> | undefined

/** Unit-length vectors, one per text, in the same order. */
export async function embedTexts(
  texts: readonly string[],
): Promise<Result<number[][], 'embedding_unavailable'>> {
  if (texts.length === 0) return ok([])
  try {
    const extract = await getExtractor()
    const output = await extract([...texts], { pooling: 'mean', normalize: true })
    return ok(output.tolist())
  } catch {
    // A failed download or load must be retried on the next call, not cached.
    extractor = undefined
    return err('embedding_unavailable')
  }
}

function getExtractor(): Promise<FeatureExtractor> {
  extractor ??= import('@huggingface/transformers').then(
    ({ pipeline }) =>
      pipeline('feature-extraction', EMBEDDING_MODEL, {
        dtype: 'q8',
      }) as Promise<unknown> as Promise<FeatureExtractor>,
  )
  return extractor
}
