# Modèle de détourage

`u2netp.onnx` : modèle U²-Net léger utilisé localement pour retirer l'arrière-plan d'une photo fournie volontairement par l'étudiant. La photo ne part pas vers un service d'image externe.

- Source du fichier : [publication rembg](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx)
- Modèle d'origine : [U-2-Net](https://github.com/xuebinqin/U-2-Net), licence Apache-2.0
- SHA-256 : `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`
- Taille : 4 574 861 octets

Le détourage ne modifie que la transparence de l'image. L'original reste disponible et l'étudiant choisit la version pour chaque CV généré.
