// client.mjs — the page for clients, made nicer: - and + around each quantity, the estimate as it changes, and one request per press. The page works without it.
const form = document.querySelector('.order')
const sum = form?.querySelector('.sum')
const page = document.querySelector('.site')

function count () {
  let total = 0
  for (const input of form.querySelectorAll('.good input')) {
    const n = Math.max(0, Math.trunc(Number(input.value)) || 0)
    input.closest('.good').toggleAttribute('data-on', n > 0)
    total += n * (Number(input.dataset.price) || 0)
  }
  if (!sum) return
  const currency = sum.dataset.currency
  sum.querySelector('output').textContent = total.toLocaleString(page.lang === 'fr' ? 'fr-FR' : 'en-GB', currency ? { style: 'currency', currency, minimumFractionDigits: Number.isInteger(total) ? 0 : 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 2 })
}
if (form) {
  for (const input of form.querySelectorAll('.good input')) {
    const name = input.closest('.good').querySelector('b').textContent
    for (const [sign, step, where] of [['−', -1, 'beforebegin'], ['+', 1, 'afterend']]) {
      const button = document.createElement('button')
      button.type = 'button'
      button.textContent = sign
      button.setAttribute('aria-label', sign + '1 ' + name)
      button.addEventListener('click', () => {
        input.value = String(Math.min(Number(input.max), Math.max(0, (Math.trunc(Number(input.value)) || 0) + step)))
        count()
      })
      input.insertAdjacentElement(where, button)
    }
  }
  form.addEventListener('input', count)
  form.addEventListener('submit', () => { form.querySelector('.you > button').disabled = true })
  // back from the next page, the form is as it was left
  window.addEventListener('pageshow', () => { form.querySelector('.you > button').disabled = false; count() })
}
