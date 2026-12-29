-- Aula: pagamento online con Stripe Checkout.

ALTER TABLE ordini
  -- Pagina di pagamento aperta su Stripe per questo ordine (cs_...): una sola.
  ADD COLUMN sessione_stripe    text,
  -- Somma incassata su un ordine che non si può più confermare: la segreteria
  -- deve restituirla o fare posto. Vuoto = niente da controllare.
  ADD COLUMN problema_pagamento text;

CREATE UNIQUE INDEX ordini_sessione_stripe ON ordini (sessione_stripe) WHERE sessione_stripe IS NOT NULL;
