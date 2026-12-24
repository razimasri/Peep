# Reader models

Model weights that Peep loads when they are present and does without when they
are not. Nothing in this folder except this file is committed.

## `pix2text-mfr-1.5/`: the maths second opinion

The maths second opinion (`webui/whiskers/second-opinion.js`) reads printed
formulas again from the page picture with Pix2Text MFR 1.5
([breezedeus/pix2text-mfr-1.5](https://huggingface.co/breezedeus/pix2text-mfr-1.5);
code and weights MIT) and lists where that reading differs from the extracted
maths. It needs three files, about 120 MB together:

```
webui/vendor/models/pix2text-mfr-1.5/encoder_model.onnx   (87 MB)
webui/vendor/models/pix2text-mfr-1.5/decoder_model.onnx   (32 MB)
webui/vendor/models/pix2text-mfr-1.5/tokenizer.json
```

Place them one of two ways:

```bash
# from a Pix2Text installation on this computer
mkdir -p webui/vendor/models/pix2text-mfr-1.5
cp ~/.pix2text/1.1/mfr-1.5-onnx/{encoder_model.onnx,decoder_model.onnx,tokenizer.json} webui/vendor/models/pix2text-mfr-1.5/

# or from Hugging Face
mkdir -p webui/vendor/models/pix2text-mfr-1.5 && cd webui/vendor/models/pix2text-mfr-1.5
for f in encoder_model.onnx decoder_model.onnx tokenizer.json; do
  curl -LO "https://huggingface.co/breezedeus/pix2text-mfr-1.5/resolve/main/$f"
done
```

The files are used as published; Peep does not change them. Without them the
check is off: the command line says so in one line and the browser shows it as
off. Peep itself never fetches them from another site.

The command line reads another folder when `PEEP_FORMULA_MODEL` names one:

```bash
PEEP_FORMULA_MODEL=~/.pix2text/1.1/mfr-1.5-onnx node tools/whiskers.mjs second-opinion SOURCE.pdf
```
