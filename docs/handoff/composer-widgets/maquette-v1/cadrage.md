# Cadrage — barre d'état du composer

travail: creation
fidelite: interactive
dossier: docs/handoff/composer-widgets/maquette-v1
raison: la demande est un placement (choisir où vit une information) ; sans geste on ne peut pas juger, donc une scène jouable et non un wireframe.
regions:
  - le composer et sa barre d'état — source: capture — captures fournies par l'utilisateur (barre de métriques : 87 tok/s, cache 96 %, 8 fichiers, mémoire 30|0, 0,04 $, 10 %)
  - le panneau de droite : Context — source: capture — même capture (73 % utilisé, 291,7K/400K, barre empilée, autocompact)
  - le panneau de droite : Environment — source: capture — même capture (dépôts, worktree, Remote Control)
  - la nouvelle section après Environment — source: demande — aucune source écran : à dessiner comme proposition, nommée comme telle
hors-champ:
  - l'envoi réel d'un message — aucune source : hors du sujet, non dessiné
  - le menu du modèle — aucune source : non dessiné
  - la liste des sessions (barre latérale gauche) — aucune source : non dessinée, la scène commence au chat

## Décisions
- la barre est **attachée au bas de la zone de saisie** (même cadre, filet de séparation), pas flottante au-dessus d'elle ;
- la nouvelle section du panneau s'appelle **Composer** et sert à **choisir les métriques** : c'est ce qui lui donne une raison d'exister au lieu d'être un doublon de la barre ;
- un interrupteur allume ou éteint un widget : la barre se met à jour réellement (c'est le geste que le lecteur doit pouvoir juger).
