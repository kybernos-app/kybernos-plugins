## Regard

- **vu** (1280×860, clair) : la barre d'état — l'objet même de la maquette — tombait **sous le pli** à 862 px ;
  le fil de conversation portait un vide de 250 px qui donnait l'impression d'un écran inachevé ; et la section
  `Composer` du panneau était coupée à mi-hauteur. Trois défauts, aucun visible sans ouvrir la capture.
- **corrigé** : densité du panneau resserrée (rangées 3→2 px, marges de section 14→11 px, note sur une ligne),
  explication de tête ramenée à trois lignes, `justify-content:flex-end` + un vrai tour de conversation
  (message, ligne d'outil « Lu 6 fichiers », deux réponses) pour que le fil se remplisse par le contenu et non par du vide.
- **corrigé après mesure** : une capture à 430 px semblait déborder de partout. Sonde dans le DOM :
  `clientWidth = 485`, `scrollWidth = 485`, zéro élément hors cadre — Chrome headless clampe la fenêtre à 485 px,
  et l'image était un **recadrage** d'une mise en page saine. Le palier étroit a été refait et relu à 485 px.
- **laissé** : les valeurs de la barre et du panneau sont celles des captures de l'utilisateur (87 tok/s, 96 %,
  8 fichiers, 30 · 0, 0,04 $, 73 %, 291,7K/400K, 220,9K…) — elles ne sont pas arrondies ni « embellies », une
  donnée réelle ne se réécrit pas. Le point des fichiers reste **ambre** et non rouge : ce n'est pas une erreur.
- **laissé** : la barre ne bat pas (aucune animation de fraîcheur). C'est une question ouverte posée dans la page,
  pas un oubli — une valeur qui bouge chaque seconde attire l'œil pour rien.
