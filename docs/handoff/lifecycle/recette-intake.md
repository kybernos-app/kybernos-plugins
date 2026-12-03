# Recette — retours à traiter

*2026-12-01 · 3 retours : 1 bug · 2 améliorations*

| # | Type | Titre | Détail | Priorité | Source | Captures | Ajouté |
|---|------|-------|--------|----------|--------|----------|--------|
| 1 | bug | Aucun outil vidéo : les modèles vidéo du serveur sont inutilisables | DSH-08 — catalogue de dev du 29/11 : `flux-klein` (image, 0,02 $/image), `video-lite` (0,04 $/s), `video-standard` (0,20 $/s). `create_image` vérifié en direct (flux-3-image, 0,048 $). Aucun `create_video` ni `create_speech` dans le dépôt. | haute | journal DSH-08 + mesure du catalogue | — | 2026-12-01 |
| 2 | amélioration | Bouton « Publier en ligne » sur un fichier HTML | AME-07 — `site_publish` existe (`kybernos-cloud/site-publish.mjs`, 50 fichiers / 2 Mo / 4 Mo, `<nom>.kaby.app`), aucun bouton dans l'interface : un non-dev ne découvre jamais que c'est possible. | haute | journal AME-07 | — | 2026-12-01 |
| 3 | amélioration | Mise à jour en un clic, sans terminal | AME-01 — le dialogue « Mise à jour disponible » donne trois étapes de développeur (`git pull`, `node scripts/dsh-lifecycle.mjs upgrade`, redémarrer) avec un bouton *Copy*. `kybernos-maintenance/client.js` ≈ l. 746-1200. | haute | journal AME-01 | capture du dialogue | 2026-12-01 |
