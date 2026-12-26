# Credits

## Body, shapes, skin, core clothes and hair

From [MakeHuman](http://www.makehumancommunity.org/), released by the MakeHuman project under CC0 1.0.
Core items used: female_casualsuit01, female_casualsuit02, female_elegantsuit01, female_sportsuit01, male_casualsuit01, male_casualsuit02, male_casualsuit03, male_casualsuit04, male_casualsuit05, male_casualsuit06, male_elegantsuit01, male_worksuit01, shoes01, shoes02, shoes03, shoes04, shoes05, shoes06, fedora, fedora_cocked, afro01, bob01, bob02, Braid01, long01, ponytail01, short01, short02, short03, short04, HighPolyEyes, Eyelashes01, eyelashes02, eyebrow001, eyebrow004, eyebrow009, Teeth_Base. The expressions of the face use MakeHuman's expression units and the tongue of its base mesh.

## Community clothes

Packed for the browser and with resized pictures, otherwise unchanged:

- short_tail_camo_tee: by DredNicolson, [CC BY](https://creativecommons.org/licenses/by/3.0/)
- Tank_Top_01, F_Dress_01, F_Dress_02, F_Dress_03, F_Dress_04, F_Beach_Dress_01, Fishing_Hat_01: by Mindfront (Sweden), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)
- VNeckTop, Sleeveless, Coat, Tightjeans, JeansSkirt, WinterBoots, glasses: by punkduck, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)

## Clothes catalog

The garments and fabrics of the catalog were made for this app and are CC0, apart from these CC0 designs taken from the ara3d-data package: the suits by Margaret Toigo, the kimono by mindfront, the flapper dress by aethelraed and the ancient tunic by wdg.

## Hair

Most hairstyles, the beards and the moustaches were made for this app. These are CC0, from the ara3d-data package: three bobs with fringe by Margaret Toigo, two styles by culturalibre and the French braid by Elvaerwyn.

## Tattoos

Most tattoo designs are icons from [game-icons.net](https://game-icons.net/) by Lorc, Delapouite, Caro Asercion and other contributors, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), changed for this app: combined, thinned and softened. The mandalas, bands, butterfly, lotus, wings and lines were drawn for this app. The words are set in Great Vibes, Tiro Devanagari Hindi and UnifrakturCook, SIL Open Font License.

## Real head shapes

The average head, the 170 face shapes and the 48 invented faces come from [GNM Head](https://github.com/google/gnm) by Google, Apache License 2.0, in the browser version of [XR Blocks assets](https://github.com/xrblocks/assets-gnm), Apache License 2.0. The table of matching face points is from gnm-webcam-puppet by Eduardo Alvarado (XR Blocks samples), Apache License 2.0. Changed for this app: carried over to the MakeHuman body and stored smaller.

## Real body shapes

The body shapes, the 12 builds of real people and the natural folds of heavier bodies come from GNM Body (preview v4) by Google, Apache License 2.0. Changed for this app: carried over to the MakeHuman body and stored smaller. The soft shading of the skin (`assets/tex/body_ao.webp`) was computed from that body with [Blender](https://www.blender.org/).

## Face reader

The 624 face points are read by the GNM Landmarks Regressor by Google, Apache License 2.0 (`vendor/litert/face_points.*.bin`, the original file in two parts). `assets/face_points.json` says where they lie on the MakeHuman body.

## Software

- [three.js](https://threejs.org/), MIT License (`vendor/three/LICENSE`)
- [MediaPipe](https://ai.google.dev/edge/mediapipe) and its models, by Google, Apache License 2.0 (`vendor/mediapipe/LICENSE`)
- [LiteRT.js](https://github.com/google-ai-edge/litert) 2.6.0, by Google, Apache License 2.0 (`vendor/litert/LICENSE`). One import path was changed.
- [libheif](https://github.com/strukturag/libheif) through [libheif-js](https://github.com/catdad-experiments/libheif-js) 1.23.7, unchanged, LGPL 3.0 (`vendor/libheif/LICENSE`). Opens HEIC photos.
