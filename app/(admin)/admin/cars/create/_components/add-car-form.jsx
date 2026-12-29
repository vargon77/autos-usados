"use client";

import { useMemo, useState } from "react";
import { z } from "zod";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AlertCircle, CheckCircle2, Loader2, Sparkles, X } from "lucide-react";
import { addCar, decodeCarVin, processCarImageWithAI } from "@/actions/cars";
import { resolveVehicle } from "@/lib/conflictos";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import MarketPriceReference from "./market-price-reference";

const bodyTypes = ["Sedán", "SUV", "Hatchback", "Convertible", "Coupé", "Wagon", "Pickup"];
const fuelTypes = ["Gasolina", "Diésel", "Eléctrico", "Híbrido", "Híbrido Enchufable"];
const transmissions = ["Automática", "Manual", "Semiautomática"];
const statuses = ["AVAILABLE", "UNAVAILABLE", "SOLD"];
const MAX_CAR_IMAGES = 10;
const MAX_ANALYSIS_IMAGES = 8;
const MAX_ORIGINAL_IMAGE_SIZE = 12 * 1024 * 1024;
const MAX_IMAGE_DATA_URL_LENGTH = 700_000;

const schema = z.object({
  make: z.string().min(1, "La marca es obligatoria"),
  model: z.string().min(1, "El modelo es obligatorio"),
  year: z.coerce.number().int().min(1980).max(new Date().getFullYear() + 1),
  price: z.coerce.number().positive(),
  mileage: z.coerce.number().int().nonnegative(),
  color: z.string().min(1),
  fuelType: z.enum(fuelTypes),
  transmission: z.enum(transmissions),
  bodyType: z.enum(bodyTypes),
  version: z.string().max(80),
  motorization: z.string().max(80),
  vin: z.string().trim().transform((value) => value.toUpperCase())
    .refine((value) => !value || /^[A-HJ-NPR-Z0-9]{17}$/.test(value), "El NIV debe tener 17 caracteres válidos."),
  damages: z.string().max(500),
  seats: z.preprocess((value) => value === "" ? undefined : value, z.coerce.number().int().positive().optional()),
  description: z.string().min(10),
  status: z.enum(statuses),
  featured: z.boolean(),
});

async function fileToDataUrl(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`No se pudo procesar la imagen "${file.name}".`);
  }

  let width = bitmap.width;
  let height = bitmap.height;
  const scale = Math.min(1, 1600 / width, 1600 / height);
  width = Math.round(width * scale);
  height = Math.round(height * scale);

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("El navegador no pudo preparar la imagen para subirla.");
  }

  let quality = 0.82;
  let dataUrl = "";
  const encode = () => {
    canvas.width = width;
    canvas.height = height;
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    return canvas.toDataURL("image/jpeg", quality);
  };

  dataUrl = encode();
  while (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH && quality > 0.52) {
    quality = Math.max(0.52, quality - 0.1);
    dataUrl = encode();
  }
  while (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH && Math.max(width, height) > 640) {
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
    dataUrl = encode();
  }

  bitmap.close();
  if (dataUrl.length > MAX_IMAGE_DATA_URL_LENGTH) {
    throw new Error(`No se pudo reducir "${file.name}" al tamaño permitido.`);
  }
  return dataUrl;
}

function normalizeChoice(value, options, aliases = {}) {
  if (!value) return "";
  const normalized = value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
  const alias = aliases[normalized];
  if (alias) return alias;
  return options.find((option) =>
    option.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase() === normalized
  ) || "";
}

function confidenceLabel(confidence) {
  return {
    alto: "Confianza alta",
    medio: "Confianza media",
    bajo: "Confianza baja",
  }[confidence] || "";
}

function imageConfidenceLabel(confidence) {
  return {
    high: "alta",
    medium: "media",
    low: "baja",
  }[confidence] || "baja";
}

const fieldLabels = {
  make: "Marca",
  model: "Modelo",
  year: "Año",
  version: "Versión",
  motorization: "Motorización",
  transmission: "Transmisión",
  bodyType: "Carrocería",
};

function FormInput({ id, label, register, type = "text", placeholder, error, confidence }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="flex min-h-5 items-center justify-between gap-2 text-sm font-medium text-[#0F2942]">
        <span>{label}</span>
        {confidence && (
          <span className="text-xs font-normal text-slate-500">{confidenceLabel(confidence)}</span>
        )}
      </label>
      <Input
        id={id}
        type={type}
        placeholder={placeholder}
        className="h-11 border-slate-300 bg-white focus-visible:ring-[#FF6B00]"
        {...register}
      />
      {error && <p className="text-sm text-red-600">{error.message}</p>}
    </div>
  );
}

function FormSelect({ id, label, register, options, placeholder, error, optionLabels = {} }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block text-sm font-medium text-[#0F2942]">{label}</label>
      <select
        id={id}
        className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6B00]"
        {...register}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => <option key={option} value={option}>{optionLabels[option] || option}</option>)}
      </select>
      {error && <p className="text-sm text-red-600">{error.message}</p>}
    </div>
  );
}

export default function AddCarForm() {
  const router = useRouter();
  const [images, setImages] = useState([]);
  const [processingImages, setProcessingImages] = useState(false);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [decodingVin, setDecodingVin] = useState(false);
  const [vinReport, setVinReport] = useState(null);
  const [imageReport, setImageReport] = useState(null);
  const [vinConfidence, setVinConfidence] = useState({});
  const [imageConfidence, setImageConfidence] = useState(null);
  const {
    register,
    handleSubmit,
    setValue,
    getValues,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      make: "",
      model: "",
      year: "",
      price: "",
      mileage: "",
      color: "",
      fuelType: "",
      transmission: "",
      bodyType: "",
      version: "",
      motorization: "",
      vin: "",
      damages: "",
      seats: "",
      description: "",
      status: "AVAILABLE",
      featured: false,
    },
  });
  const vinValue = watch("vin") || "";
  const validVin = /^[A-HJ-NPR-Z0-9]{17}$/i.test(vinValue.trim());
  const conflictReport = useMemo(() => {
    if (!vinReport || !imageReport) return null;
    const mappings = {
      make: "make",
      model: "model",
      year: "year",
      version: "version",
      motorization: "motorization",
      transmission: "transmission",
      bodyType: "bodyType",
    };
    const claims = Object.fromEntries(Object.entries(mappings).map(([key, imageKey]) => {
      const fieldClaims = [];
      const vinValue = vinReport.fields[key]?.value;
      const imageValue = imageReport[imageKey];
      if (vinValue) fieldClaims.push({ source: "ia_niv", value: vinValue });
      if (imageValue) fieldClaims.push({ source: "ia_fotos", value: imageValue });
      return [key, fieldClaims];
    }));
    return resolveVehicle(claims);
  }, [vinReport, imageReport]);

  function registerSuggestedField(name) {
    const registration = register(name);
    return {
      ...registration,
      onChange(event) {
        registration.onChange(event);
        setVinConfidence((current) => {
          if (!current[name]) return current;
          const next = { ...current };
          delete next[name];
          return next;
        });
      },
    };
  }

  async function decodeVin() {
    if (!validVin || decodingVin) return;
    setDecodingVin(true);
    setVinReport(null);
    setImageReport(null);
    setVinConfidence({});
    try {
      const result = await decodeCarVin(vinValue);
      if (!result.success) {
        toast.error(result.error || "No se pudo analizar el NIV.");
        return;
      }
      setValue("vin", result.data.vin, { shouldValidate: true, shouldDirty: true });
      setVinReport(result.data);
      toast.success("Análisis orientativo listo. Revisa las sugerencias antes de aplicarlas.");
    } catch (error) {
      toast.error(error.message || "No se pudo analizar el NIV.");
    } finally {
      setDecodingVin(false);
    }
  }

  function applyVinSuggestions() {
    if (!vinReport) return;

    const fields = vinReport.fields;
    const values = {
      make: fields.make.value,
      model: fields.model.value,
      year: /^\d{4}$/.test(fields.year.value) &&
        Number(fields.year.value) >= 1980 &&
        Number(fields.year.value) <= new Date().getFullYear() + 1
        ? fields.year.value
        : "",
      version: fields.version.value,
      motorization: fields.motorization.value,
      transmission: normalizeChoice(fields.transmission.value, transmissions, {
        automatic: "Automática",
        "semi-automatic": "Semiautomática",
      }),
      bodyType: normalizeChoice(fields.bodyType.value, bodyTypes, {
        sedan: "Sedán",
        coupe: "Coupé",
        wagon: "Wagon",
        pickup: "Pickup",
      }),
    };

    const confidence = {};
    for (const [field, value] of Object.entries(values)) {
      if (!value) continue;
      setValue(field, value, { shouldValidate: true, shouldDirty: true });
      confidence[field] = fields[field].confidence;
    }
    setVinConfidence(confidence);
    toast.success("Sugerencias aplicadas. Revisa y corrige cada campo antes de guardar.");
  }

  async function onFiles(event) {
    const files = Array.from(event.target.files || []);
    const remaining = MAX_CAR_IMAGES - images.length;
    if (remaining <= 0) {
      toast.error(`Puedes agregar hasta ${MAX_CAR_IMAGES} fotos por vehículo.`);
      event.target.value = "";
      return;
    }

    const filesToProcess = files.slice(0, remaining);
    if (files.length > remaining) {
      toast.error(`Se aceptaron las primeras ${remaining} fotos; el máximo es ${MAX_CAR_IMAGES}.`);
    }
    if (filesToProcess.some((file) =>
      file.size > MAX_ORIGINAL_IMAGE_SIZE ||
      !["image/jpeg", "image/png", "image/webp"].includes(file.type)
    )) {
      toast.error("Usa imágenes JPEG, PNG o WebP de hasta 12 MB cada una.");
      event.target.value = "";
      return;
    }

    event.target.value = "";
    setProcessingImages(true);
    try {
      const values = [];
      for (const file of filesToProcess) {
        values.push(await fileToDataUrl(file));
      }
      setImages((current) => [...current, ...values].slice(0, MAX_CAR_IMAGES));
      setImageConfidence(null);
      setImageReport(null);
    } catch (error) {
      toast.error(error.message);
    } finally {
      setProcessingImages(false);
    }
  }

  function removeImage(index) {
    setImages((current) => current.filter((_, imageIndex) => imageIndex !== index));
    setImageConfidence(null);
    setImageReport(null);
  }

  async function analyzeImage() {
    if (!images[0] || analyzing) return;
    setAnalyzing(true);
    try {
      const result = await processCarImageWithAI(images.slice(0, MAX_ANALYSIS_IMAGES));
      if (!result.success) {
        toast.error(result.error || "No se pudo analizar la imagen.");
        return;
      }

      const { data } = result;
      setImageReport(data);
      const fields = ["make", "model", "color", "bodyType", "fuelType", "transmission", "damages", "description"];
      for (const field of fields) {
        if (data[field] && !getValues(field)) {
          setValue(field, data[field], { shouldValidate: true, shouldDirty: true });
        }
      }

      if (data.year && !getValues("year")) {
        const year = Number(data.year);
        if (Number.isInteger(year) && year >= 1980 && year <= new Date().getFullYear() + 1) {
          setValue("year", String(year), { shouldValidate: true, shouldDirty: true });
        }
      }
      if (data.odometer_km && !getValues("mileage")) {
        setValue("mileage", data.odometer_km, { shouldValidate: true, shouldDirty: true });
      }
      if (data.vin && data.vinCheckDigitValid !== false && !getValues("vin")) {
        setValue("vin", data.vin, { shouldValidate: true, shouldDirty: true });
      }

      setImageConfidence(data.confidence);
      toast.success("Análisis listo. Confirma marca, modelo y NIV con el documento REPUVE; los datos manuales no se sobrescribieron.");
    } catch (error) {
      toast.error(error.message || "No se pudo analizar la imagen.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function submit(values) {
    setLoading(true);
    try {
      const result = await addCar({ carData: values, images });
      if (!result.success) {
        toast.error(result.error || "No se pudo registrar el vehículo.");
        return;
      }
      toast.success("Vehículo registrado.");
      router.push("/admin/cars");
    } catch (error) {
      toast.error(error.message || "No se pudo registrar el vehículo.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit(submit)} className="mx-auto grid w-full max-w-4xl gap-6">
      <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h1 className="text-2xl font-bold text-[#0F2942]">Publica un auto</h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          Completa los datos del vehículo. Podemos sugerir información a partir del NIV o de una foto;
          tú decides qué conservar antes de publicar.
        </p>
      </div>

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2942]">1. Identificación del vehículo</h2>
          <p className="mt-1 text-sm text-slate-600">
            Si tienes el NIV, úsalo para obtener sugerencias y ahorrar captura manual.
          </p>
        </div>

        <div className="rounded-lg border border-slate-200 bg-[#F4F6F8] p-4">
          <label htmlFor="vin" className="mb-2 block text-sm font-medium text-[#0F2942]">
            NIV / VIN
          </label>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Input
              id="vin"
              placeholder="17 caracteres, por ejemplo 3C6SRBDTSPGS52038"
              maxLength={17}
              autoComplete="off"
              className="h-11 flex-1 border-slate-300 bg-white uppercase tracking-wider focus-visible:ring-[#FF6B00]"
              {...register("vin", {
                onChange: () => {
                  setVinReport(null);
                  setVinConfidence({});
                },
              })}
            />
            <Button
              type="button"
              onClick={decodeVin}
              disabled={!validVin || decodingVin}
              className="brand-cta h-11 w-full sm:w-auto"
            >
              {decodingVin ? (
                <><Loader2 className="h-4 w-4 animate-spin" />Analizando NIV...</>
              ) : (
                <><Sparkles className="h-4 w-4" />Facilitar captura</>
              )}
            </Button>
          </div>
          {errors.vin && <p className="mt-2 text-sm text-red-600">{errors.vin.message}</p>}
          <p className="mt-2 text-xs leading-5 text-slate-600">
            El análisis es orientativo: no sustituye la consulta oficial en REPUVE ni la factura.
            El NIV no se envía hasta que pulses el botón.
          </p>
        </div>

        {vinReport && (
          <div className="space-y-4 rounded-lg border border-orange-200 bg-orange-50/70 p-4" aria-live="polite">
            <div className="flex items-start gap-3">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-[#FF6B00]" />
              <div>
                <h3 className="font-semibold text-[#0F2942]">Sugerencias del decodificador</h3>
                <p className="mt-1 text-sm leading-5 text-slate-700">
                  Revisa cada dato. La confianza indica qué tan orientativa es la identificación por NIV;
                  confirma especialmente los datos de confianza baja o media.
                </p>
              </div>
            </div>

            <dl className="grid gap-3 sm:grid-cols-2">
              {Object.entries(fieldLabels).map(([field, label]) => {
                const suggestion = vinReport.fields[field];
                return (
                  <div key={field} className="rounded-md border border-orange-100 bg-white p-3">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</dt>
                    <dd className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm font-medium text-[#0F2942]">
                      <span>{suggestion.value || "No confirmable por NIV"}</span>
                      <span className="rounded-full bg-[#F4F6F8] px-2 py-1 text-xs font-normal text-slate-600">
                        {confidenceLabel(suggestion.confidence)}
                      </span>
                    </dd>
                  </div>
                );
              })}
            </dl>

            {vinReport.requiresExternalValidation && (
              <p className="text-sm leading-5 text-slate-700">
                <strong>Validación necesaria:</strong>{" "}
                {vinReport.validationReason || "Contrasta marca, versión y año con REPUVE y la factura del vehículo."}
              </p>
            )}
            {conflictReport?.requiresReview && (
              <div className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900" role="alert">
                NIV y fotos discrepan en:{" "}
                {Object.entries(conflictReport.fields)
                  .filter(([, field]) => field.status === "discrepancia")
                  .map(([field]) => fieldLabels[field] || field)
                  .join(", ")}.
                Revisa factura y REPUVE; no se eligió automáticamente ningún dato.
              </div>
            )}

            <Button
              type="button"
              onClick={applyVinSuggestions}
              disabled={!Object.values(vinReport.fields).some((field) => field.value)}
              className="brand-cta w-full sm:w-auto"
            >
              <CheckCircle2 className="h-4 w-4" />
              Aplicar sugerencias a los campos
            </Button>
            <p className="text-xs text-slate-600">
              Solo se aplican los datos disponibles; puedes editarlos o descartarlos antes de guardar.
            </p>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <FormInput id="make" label="Marca *" placeholder="Ej. Dodge" register={registerSuggestedField("make")} error={errors.make} confidence={vinConfidence.make} />
          <FormInput id="model" label="Modelo *" placeholder="Ej. Ram 1500" register={registerSuggestedField("model")} error={errors.model} confidence={vinConfidence.model} />
          <FormInput id="year" label="Año modelo *" type="number" placeholder="Ej. 2023" register={registerSuggestedField("year")} error={errors.year} confidence={vinConfidence.year} />
          <FormInput id="version" label="Versión" placeholder="Ej. Laramie" register={registerSuggestedField("version")} confidence={vinConfidence.version} />
          <FormInput id="motorization" label="Motorización" placeholder="Ej. 5.7 L V8" register={registerSuggestedField("motorization")} confidence={vinConfidence.motorization} />
        </div>
      </section>

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2942]">2. Características y precio</h2>
          <p className="mt-1 text-sm text-slate-600">Completa los datos que no se pueden confirmar por NIV.</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <FormSelect id="bodyType" label="Carrocería *" placeholder="Selecciona carrocería" options={bodyTypes} register={registerSuggestedField("bodyType")} error={errors.bodyType} confidence={vinConfidence.bodyType} />
          <FormSelect id="transmission" label="Transmisión *" placeholder="Selecciona transmisión" options={transmissions} register={registerSuggestedField("transmission")} error={errors.transmission} confidence={vinConfidence.transmission} />
          <FormSelect id="fuelType" label="Combustible *" placeholder="Selecciona combustible" options={fuelTypes} register={register("fuelType")} error={errors.fuelType} />
          <FormInput id="color" label="Color *" placeholder="Ej. Blanco" register={register("color")} error={errors.color} />
          <FormInput id="price" label="Precio (MXN) *" type="number" placeholder="Ej. 450000" register={register("price")} error={errors.price} />
          <FormInput id="mileage" label="Kilometraje (km) *" type="number" placeholder="Ej. 35000" register={register("mileage")} error={errors.mileage} />
          <FormInput id="seats" label="Número de asientos" type="number" placeholder="Ej. 5" register={register("seats")} error={errors.seats} />
          <MarketPriceReference
            target={{
              make: watch("make"),
              model: watch("model"),
              year: watch("year"),
              version: watch("version"),
              mileage: watch("mileage"),
              state: "",
            }}
            onApplyPrice={(price) => setValue("price", String(price), { shouldValidate: true, shouldDirty: true })}
          />
        </div>
      </section>

      <section className="space-y-5 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <div>
          <h2 className="text-lg font-semibold text-[#0F2942]">3. Fotos y descripción</h2>
          <p className="mt-1 text-sm text-slate-600">
            Las fotos ayudan a presentar el vehículo. El análisis visual solo propone datos visibles.
          </p>
        </div>
        <div className="space-y-3">
          <label htmlFor="car-images" className="block text-sm font-medium text-[#0F2942]">Fotos del vehículo</label>
          <Input id="car-images" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={processingImages || images.length >= MAX_CAR_IMAGES} onChange={onFiles} className="min-h-11 border-slate-300 bg-white file:mr-3 file:rounded file:border-0 file:bg-slate-100 file:px-3 file:py-2 file:font-medium file:text-[#0F2942]" />
          <p className="text-xs text-slate-500">
            Hasta {MAX_CAR_IMAGES} fotos JPEG, PNG o WebP. Se optimizan para subirlas; máximo 12 MB por archivo original.
            Fotos agregadas: {images.length}/{MAX_CAR_IMAGES}.
          </p>
          {processingImages && (
            <p className="flex items-center gap-2 text-sm text-slate-600" role="status">
              <Loader2 className="h-4 w-4 animate-spin" />Preparando fotos para la carga...
            </p>
          )}
          {images.length > 0 && (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
              {images.map((image, index) => (
                <div key={`${index}-${image.length}`} className="relative aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
                  <img src={image} alt={`Foto ${index + 1} del vehículo`} className="h-full w-full object-cover" />
                  <span className="absolute bottom-1 left-1 rounded bg-[#0F2942]/85 px-2 py-0.5 text-xs text-white">
                    Foto {index + 1}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    aria-label={`Quitar foto ${index + 1}`}
                    className="absolute right-1 top-1 flex h-8 w-8 items-center justify-center rounded-full bg-white/95 text-[#0F2942] shadow hover:bg-orange-50 hover:text-[#FF6B00]"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          {images.length > 0 && (
            <Button type="button" variant="outline" onClick={analyzeImage} disabled={analyzing} className="border-[#0F2942] text-[#0F2942] hover:bg-slate-100">
              {analyzing
                ? <><Loader2 className="h-4 w-4 animate-spin" />Analizando fotos...</>
                : <><Sparkles className="h-4 w-4" />Analizar {Math.min(images.length, MAX_ANALYSIS_IMAGES)} foto(s) para sugerir datos</>}
            </Button>
          )}
          {imageConfidence && (
            <p className="rounded-md bg-[#F4F6F8] p-3 text-sm text-slate-700">
              Lectura visual estimada: marca {imageConfidenceLabel(imageConfidence.make)},
              modelo {imageConfidenceLabel(imageConfidence.model)}, año{" "}
              {imageConfidenceLabel(imageConfidence.year)} y NIV{" "}
              {imageConfidenceLabel(imageConfidence.vin)}. Los datos que ya habías capturado
              se conservaron; revisa las sugerencias y confirma el NIV con REPUVE.
              {imageReport?.vinCheckDigitValid === false &&
                " El dígito verificador del NIV leído no coincide; no se aplicó automáticamente."}
            </p>
          )}
        </div>

        <div className="grid gap-4">
          <div className="space-y-2">
            <label htmlFor="damages" className="block text-sm font-medium text-[#0F2942]">Daños visibles</label>
            <Textarea id="damages" placeholder="Describe únicamente los daños que observaste" rows={3} {...register("damages")} />
          </div>
          <div className="space-y-2">
            <label htmlFor="description" className="block text-sm font-medium text-[#0F2942]">Descripción del vehículo *</label>
            <Textarea id="description" placeholder="Agrega detalles útiles para quien consulta el anuncio" rows={5} {...register("description")} />
            {errors.description && <p className="text-sm text-red-600">{errors.description.message}</p>}
          </div>
        </div>
      </section>

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
        <h2 className="text-lg font-semibold text-[#0F2942]">4. Publicación</h2>
        <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
          <FormSelect
            id="status"
            label="Estado del anuncio"
            placeholder="Selecciona estado"
            options={statuses}
            optionLabels={{ AVAILABLE: "Disponible", UNAVAILABLE: "No disponible", SOLD: "Vendido" }}
            register={register("status")}
          />
          <label className="flex min-h-11 items-center gap-3 rounded-md border border-slate-200 px-3 text-sm font-medium text-[#0F2942]">
            <input type="checkbox" className="h-4 w-4 accent-[#FF6B00]" {...register("featured")} />
            Destacar este vehículo
          </label>
        </div>
      </section>

      {Object.keys(errors).length > 0 && (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          Revisa los campos marcados y completa la información obligatoria.
        </p>
      )}
      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t border-slate-200 bg-[#F4F6F8]/95 p-4 backdrop-blur sm:static sm:mx-0 sm:flex-row sm:justify-end sm:rounded-xl sm:border-0 sm:bg-transparent sm:p-0 sm:backdrop-blur-none">
        <Button type="submit" disabled={loading} className="brand-cta h-12 w-full text-base font-semibold sm:w-auto sm:min-w-52">
          {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Guardando...</> : "Guardar y publicar vehículo"}
        </Button>
      </div>
    </form>
  );
}
