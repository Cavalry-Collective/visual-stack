const CHATGPT_ORIGIN = 'https://chatgpt.com'

export async function runProofreadScript (tab, script) {
  const url = await tab.url()
  if (!url || new URL(url).origin !== CHATGPT_ORIGIN) {
    throw new Error('Proofread requires a ChatGPT tab at https://chatgpt.com.')
  }

  const cdp = await tab.capabilities.get('cdp')
  const response = await cdp.send('Runtime.evaluate', {
    expression: `(async () => (\n${script}\n))()`,
    awaitPromise: true,
    returnByValue: true,
  }, { timeoutMs: 45000 })

  if (response.exceptionDetails || !Object.hasOwn(response.result ?? {}, 'value')) {
    throw new Error('The Proofread page script did not return a value.')
  }
  return response.result.value
}
