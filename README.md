# Dracoss — site web

Refonte de [dracoss.tn](https://www.dracoss.tn/) : un site d'une seule page pour
Dracoss, l'entreprise tunisoise de recyclage et de filtration de l'eau.

Tout est en français. Direction artistique proche d'Apple — très grands
caractères d'affichage, interlettrage resserré, beaucoup de blanc, chrome
translucide, animation sobre — avec un rendu 3D des produits piloté par le
défilement, sur mobile comme sur ordinateur.

## Lancer le projet

```bash
npm install
npm run dev      # serveur de développement
npm run build    # build de production dans dist/
npm run preview  # sert le build de production
```

Le résultat est statique. `dist/` peut être déposé sur n'importe quel
hébergeur statique — Netlify, Vercel, Cloudflare Pages, S3, nginx.

## Arborescence

```
index.html            balisage et contenu rédactionnel
src/css/main.css      jetons de design et mise en page
src/js/main.js        navigation, menu mobile, apparitions au défilement, compteurs
src/js/scene.js       la scène Three.js
src/js/products.js    les trois produits, construits en géométrie
public/favicon.svg
```

## L'animation au défilement

Un seul canevas WebGL fixe se trouve derrière la page. Les sections sont de
deux types :

- `.pane` — opaque, elle recouvre le canevas en défilant par-dessus ;
- `.stage` — transparente, elle laisse voir le canevas.

Trois produits y sont modélisés en géométrie réelle plutôt qu'en forme
abstraite : le moteur **Hydreau**, le **purificateur de robinet** et le
**filtre de douche**. L'éclairage vient d'une carte d'environnement, ce sont
donc les matériaux qui font le rendu — aluminium brossé, graphite, céramique
blanche, chrome. Pas de `transmission` : elle exige sa propre cible de rendu à
chaque image et coûte, sur téléphone, plus que ce qu'elle apporte à cette
taille.

La chorégraphie est **arrimée au DOM, pas à un pourcentage de défilement.**
Chaque élément `[data-anchor]` désigne une pose :

```html
<div class="stage__anchor" data-anchor data-pose="tapHero"></div>
```

À chaque image, la scène repère l'ancre la plus proche du centre de la fenêtre,
y déplace le produit, et le fait tourner selon la distance déjà parcourue par
cette ancre dans la fenêtre — **c'est le défilement qui fait tourner l'objet.**
La position et l'échelle se fondent entre les deux ancres les plus proches.
C'est ce qui maintient l'animation alignée sur un téléphone comme sur un écran
27" sans images-clés spécifiques à chaque point de rupture : la mise en page
bouge, l'animation suit.

Chaque pose nomme le produit à afficher, son angle au centre de la fenêtre, la
rotation balayée sur un passage complet, et son échelle. Les produits partagent
leurs matériaux : le passage de l'un à l'autre se fait donc par relais — le
sortant s'efface, l'entrant apparaît — et non par fondu croisé, qui ferait se
disputer la même opacité.

Pour ajouter une étape, il suffit d'ajouter une section transparente et d'y
déposer une ancre dans la colonne où le produit doit apparaître. Aucune
modification de JavaScript n'est nécessaire.

### Performance et solutions de repli

- Densité de pixels plafonnée à 2 (1,75 sur petit écran).
- Résolution de la fenêtre recalculée au redimensionnement et à la rotation.
- Amortissement indépendant de la fréquence d'images : un écran 120 Hz ne
  rattrape pas quatre fois plus vite qu'un écran 30 Hz.
- Le rendu se met en pause quand l'onglet est masqué.
- `prefers-reduced-motion`, l'absence de WebGL ou une perte de contexte
  basculent sur un dégradé CSS statique. Les apparitions au défilement
  deviennent instantanées.

Les thèmes clair et sombre sont tous deux traités, via `prefers-color-scheme`
et via un attribut `data-theme` explicite.

## Avant la mise en ligne

- **Adresse de contact.** `index.html` utilise `mailto:contact@dracoss.tn`
  comme espace réservé — à remplacer par la vraie boîte de réception, ou à
  relier à un formulaire.
- **Les produits sont des modèles 3D, pas des relevés.** Les formes ont été
  dessinées à partir de la description publique des produits, sans plans ni
  photographies. Il faut les faire valider — ou les remplacer par de vrais
  rendus si des fichiers CAO existent.
- **Image Open Graph.** `og:title` et `og:description` sont renseignés ;
  ajouter `og:image` quand un visuel existera.
- **Chiffres.** Les données affichées (500 purificateurs à Kairouan,
  2 000 personnes et plus, 6 L/min, 85 % d'empreinte CO₂ en moins) proviennent
  des publications de Dracoss. À confirmer avant la mise en ligne.
- **Affichage du produit.** Le petit écran du modèle Hydreau affiche « 142 L »
  à titre d'illustration (`displayTexture()` dans `products.js`).

## Sources du contenu

Les textes ont été écrits à partir de sources publiques sur Dracoss : le
déploiement de Kairouan avec Sanofi, la JCI Hajeb Laayoun et Enda inter-arabe ;
le moteur Hydreau ; les cartouches de filtration pour robinet et douche ; les
distinctions de 2023 et 2024. Le site en ligne n'était pas joignable depuis
l'environnement de développement : **chaque affirmation doit être relue par
l'équipe.**
