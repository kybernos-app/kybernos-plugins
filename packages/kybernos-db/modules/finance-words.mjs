// What each gesture of finance-acts.mjs is called, in the approvals and in the tool of Kaby, with what it is given.
//
//   MONEY_WORDS[op] = { en, fr, args }     `args` in one line, for the agent

const w = (en, fr, args) => Object.freeze({ en, fr, args })
const PARTS = 'parts [{ k: invoice, supplier_invoice, expense or order, id (the number for an order), amount }]'
export const MONEY_WORDS = Object.freeze({
  invoice_issue: w('Validate the invoice:', 'Valider la facture :', 'id. It gets its number and never changes again; it is not sent'),
  invoice_copy: w('Make the same invoice again:', 'Refaire la même facture :', 'id'),
  invoice_deposit: w('Ask for a deposit on:', 'Demander un acompte sur :', 'id (a draft), percent'),
  invoice_credit: w('Make a credit note for:', 'Faire un avoir sur :', 'id, lines? [{ line, quantity }] (all that is left without it), why'),
  invoice_sent: w('Mark as sent:', 'Marquer comme envoyée :', 'id, once the email has really left'),
  invoice_reminded: w('Note a reminder for:', 'Noter une relance pour :', 'id, once the message has really left'),
  invoice_order: w('Make the invoice of the order:', 'Faire la facture de la commande :', 'order (id of an order of Sales)'),
  invoice_expenses: w('Bill expenses on:', 'Refacturer des dépenses sur :', 'id (a draft), expenses [ids]'),
  sub_bill: w('Make the next invoice of the subscription:', 'Faire la prochaine facture de l’abonnement :', 'id, issue? (true: validated at once)'),
  sub_due: w('Prepare the invoices of the subscriptions', 'Préparer les factures des abonnements', 'nothing: a draft for each subscription whose day has come'),
  bill_ok: w('Accept the invoice to pay:', 'Accepter la facture à payer :', 'id, anyway? (only when the person accepts a gap with the order)'),
  bill_dispute: w('Dispute the invoice to pay:', 'Contester la facture à payer :', 'id, why'),
  bill_order: w('Write the invoice of the purchase order:', 'Saisir la facture de la commande d’achat :', 'order (its number or id), title (the number of the supplier’s invoice), issue_date?, due_date?'),
  pay: w('Note a payment:', 'Noter un paiement :', PARTS + ', amount? (more than the parts: an advance), date?, method? (transfer, card, in_person, online, direct_debit, check, cash). It notes what happened, it moves no money'),
  pay_assign: w('Say what the payment pays:', 'Dire ce que paie le paiement :', 'payment, ' + PARTS),
  pay_failed: w('The payment was rejected:', 'Le paiement est rejeté :', 'id'),
  expense_ok: w('Approve the expense:', 'Valider la dépense :', 'id, anyway?'),
  expense_refuse: w('Refuse the expense:', 'Refuser la dépense :', 'id, why'),
  expense_reopen: w('Open the expense again:', 'Rouvrir la dépense :', 'id'),
  expense_repay: w('Note that expenses were paid back:', 'Noter le remboursement de dépenses :', 'ids (of one person), date?, method?'),
  bank_import: w('Add the transactions of a statement', 'Ajouter les opérations d’un relevé', 'lines [{ date, title (the label as the bank wrote it), amount (under zero when money goes out), key? }], account? (id), iban?, balance?, seen? (the date of the balance)'),
  bank_match: w('Match the transaction:', 'Rapprocher l’opération :', 'id, then nothing (what is proposed is accepted), or ' + PARTS + ', or payments [ids], or category (bank, taxes, wages, own, capital, refund, income, other)'),
  bank_match_all: w('Match the transactions that are sure', 'Rapprocher les opérations sûres', 'ids?'),
  bank_undo: w('Undo the match of:', 'Annuler le rapprochement de :', 'id'),
  bank_aside: w('Set aside the transaction:', 'Mettre de côté l’opération :', 'id, why?'),
  month_rows: w('List the months', 'Lister les mois', 'nothing'),
  month_close: w('Close the month:', 'Clôturer le mois :', 'month (like 2027-01), anyway? (only when the person accepts what is missing)'),
  month_reopen: w('Open the month again:', 'Rouvrir le mois :', 'id'),
  month_sent: w('Note that the accountant has the month:', 'Noter que le comptable a le mois :', 'id'),
})
