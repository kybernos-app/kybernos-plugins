// The small specialised models this bundle runs itself, beside Ollama: what each is for, and every file it is made of, pinned (address with
// its revision, size, sha256). Nothing here is believed from the network: a file that does not match is thrown away (onnx-engine.mjs).
// They are code and not catalogue data: an entry needs its reader below (`task`) and its pins, so the signed online catalogue cannot add one.
const CDN = 'https://cdn.jsdelivr.net/npm/'
const HF = 'https://huggingface.co/'
const at = (base, list) => Object.freeze(list.map(([name, path, bytes, sha256]) => Object.freeze({ name, url: base + path, bytes, sha256 })))

/** ONNX Runtime Web (Microsoft, MIT) and the tokenizers of Hugging Face (Apache-2.0): WebAssembly and JavaScript, so the same files on every computer. */
export const ENGINE = Object.freeze({
  version: '1.31.1-0.2.0',
  files: at(CDN, [
    ['ort.mjs', 'onnxruntime-web@1.31.1/dist/ort.wasm.bundle.min.mjs', 77024, '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd'],
    ['ort.wasm', 'onnxruntime-web@1.31.1/dist/ort-wasm-simd-threaded.wasm', 14848852, '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d'],
    ['tokenizers.mjs', '@huggingface/tokenizers@0.2.0/dist/tokenizers.min.mjs', 36601, '258e46332101335ce8d95aed7745b19ac3b46d37f3e159a89cf894c2ea9b1d3a']
  ])
})

const model = (m) => Object.freeze({ engine: 'onnx', ...m, bytes: m.files.reduce((n, f) => n + f.bytes, 0) })

export const ONNX_MODELS = Object.freeze([
  model({
    id: 'pii-redactor-small', initials: 'HR', use: 'privacy', licence: 'Apache-2.0', capability: 'pii.detect', task: 'spans', rank: 20, reco: true,
    role: { fr: 'Cache noms, adresses, numéros avant l’envoi, plus de 30 langues', en: 'Hides names, addresses, numbers before sending, 30+ languages' },
    files: at(HF + 'Horizon-Labs/pii-redactor-small/resolve/d68e6d89698de9bd91c1dadc49d16479024b7213/', [
      ['model.onnx', 'onnx/model_quantized.onnx', 268496006, '0866ce86f352b1a1149049e87511aa68b1cb87958a3a4fa5ef5f63536d94ffa0'],
      ['tokenizer.json', 'tokenizer.json', 34363288, 'ac6fc8196d1db9ef82e68f6088e8d77d711b8c6f07589cec7d9d59c4adfc9a1e'],
      ['tokenizer_config.json', 'tokenizer_config.json', 46440, 'ea349495764b24570b4560fe2e4a557e5c0a47e6bce782c2409b1d6445cf8633'],
      ['config.json', 'config.json', 4758, '9dcc63e7feee779caf79932f9e400b22aab11dcbd4d173453071a139b2603a62']
    ])
  }),
  model({
    id: 'phishing-email-detection', initials: 'PH', use: 'classify', licence: 'Apache-2.0', capability: 'classify.phishing', task: 'label', rank: 10,
    role: { fr: 'Repère les mails d’arnaque en anglais, se trompe parfois', en: 'Spots scam e-mails in English, sometimes wrong' },
    labels: ['legitimate', 'phishing', 'legitimate', 'phishing'],
    files: at(HF + 'lemonade-sdk/phishing-email-detection-distilbert-ONNX/resolve/48e24f5683e21b6a5e04aa60c5332caf0761e0c1/', [
      ['model.onnx', 'model.onnx', 267938324, '361ebc80a1aa7f48778ad007abed802f93fc807ffbd741e8661cf3837c200db0'],
      ['tokenizer.json', 'tokenizer.json', 711661, 'cb374d6bc042c22455946f4e09a89d29882a199fdaf8fb25be00dc8b8857a448'],
      ['tokenizer_config.json', 'tokenizer_config.json', 1480, '941895bde90e7cda1a92563935b900426e0c55d6095c25c6abdf31f38042d08e'],
      ['config.json', 'config.json', 791, '75ea628c556d013cefff9f969723a3d1c2ab0582ac662b3c7c0affc0dda49624']
    ])
  }),
  model({
    id: 'xlm-roberta-language-detection', initials: 'XL', use: 'classify', licence: 'MIT', capability: 'classify.language', task: 'label', rank: 10,
    role: { fr: 'Reconnaît 20 langues', en: 'Recognises 20 languages' },
    files: at(HF + 'protectai/xlm-roberta-base-language-detection-onnx/resolve/a82f1dd282cbcad1ab1d337e20bdc0c0d3348888/', [
      ['model.onnx', 'model_quantized.onnx', 278939489, 'abdc1b266843170cedc57a6a1206e6309a8eb9c58bc67130ab9678753cbc2086'],
      ['tokenizer.json', 'tokenizer.json', 17082688, '19232daba569c004c5fbe45f373ccaf2ee505055da00969f78a99e5754db8f25'],
      ['tokenizer_config.json', 'tokenizer_config.json', 1147, 'f90024142df07163e5e6c5b9a6ad7c8c68b22a9112af11e3db4559a9ff90f737'],
      ['config.json', 'config.json', 1417, '20c50391b46dcc14fdd9240be17807eea93df6729001db37dd66222d389b3ce7']
    ])
  }),
  model({
    id: 'multilingual-sentiments', initials: 'SE', use: 'classify', licence: 'Apache-2.0', capability: 'classify.mood', task: 'label', rank: 10,
    role: { fr: 'Humeur d’un message : content, neutre ou mécontent', en: 'Mood of a message: happy, neutral or unhappy' },
    files: at(HF + 'Xenova/distilbert-base-multilingual-cased-sentiments-student/resolve/9d9ac661fd7b0b48535a1fc99b20ae6947629e65/', [
      ['model.onnx', 'onnx/model_quantized.onnx', 135953840, '9570fdd726d952dbaf559ba0b9f38a523554f08a8038d62d9263a90dcbb3cd3e'],
      ['tokenizer.json', 'tokenizer.json', 2919615, 'a4a4fa4b10a2a40361529954532f10257fda53cb22177554a862bcc661b7e4d8'],
      ['tokenizer_config.json', 'tokenizer_config.json', 1440, '98732e4b2ce5619be1756f51eb32fd7fe56fd4060843fbd900cbe23cbce664c9'],
      ['config.json', 'config.json', 757, '89c0158e3725d30d852258638c64057228ff93d676f2c3e22ac20025a89653c7']
    ])
  }),
  model({
    id: 'dit-base-rvlcdip', initials: 'DT', use: 'classify', licence: 'MIT', capability: 'classify.document', task: 'image', rank: 10, side: 224,
    role: { fr: 'Facture, formulaire, lettre ou CV, d’après l’image', en: 'Invoice, form, letter or CV, from the picture' },
    files: at(HF + 'Xenova/dit-base-finetuned-rvlcdip/resolve/c442e246ed2a2d4a5dd1de1155dff7982e8443e0/', [
      ['model.onnx', 'onnx/model_quantized.onnx', 87538327, '240baf0ed43007ff6d7d8edeb5fc77bbd34db437bc81a173dd4deb58a9a74a94'],
      ['config.json', 'config.json', 1817, '7c8380eec42b81c91ef1b5c40c06eeaa3e3b810978441e0a5c9a2b434a63765e']
    ])
  })
])

export const onnxModel = (id) => ONNX_MODELS.find((m) => m.id === id) || null
