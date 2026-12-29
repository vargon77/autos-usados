"use client";

import { useEffect, useState } from "react";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { suggestCarPrice } from "@/actions/cars";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const money = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
});

const sellerTypes = ["particular", "agencia", "distribuidor"];
const confidenceLabels = {
  alta: "alta",
  media: "media",
  baja: "baja",
  insuficiente: "insuficiente",
};
const emptyComparable = () => ({
  make: "",
  model: "",
  year: "",
  version: "",
  mileage: "",
  price: "",
  publishedAt: "",
  state: "",
  sellerType: "particular",
  url: "",
});

export default function MarketPriceReference({ target, onApplyPrice }) {
  const [comparables, setComparables] = useState(() => Array.from({ length: 3 }, emptyComparable));
  const [conditionReserve, setConditionReserve] = useState("0");
  const [identityConfirmed, setIdentityConfirmed] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setComparables((current) => current.map((item) => ({
      ...item,
      make: item.make || target.make || "",
      model: item.model || target.model || "",
    })));
    setResult(null);
  }, [target.make, target.model, target.year, target.mileage, target.version]);

  const updateComparable = (index, key, value) => {
    setComparables((current) => current.map((item, itemIndex) =>
      itemIndex === index ? { ...item, [key]: value } : item
    ));
    setResult(null);
  };

  const calculate = async () => {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await suggestCarPrice({
        target: { ...target, identityConfirmed },
        comparables,
        conditionReserve: Number(conditionReserve),
      });
      if (!response.success) throw new Error(response.error || "No se pudo calcular el rango.");
      setResult(response.data);
    } catch (calculationError) {
      setError(calculationError.message || "No se pudo calcular el rango.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50 p-4 sm:col-span-2">
      <div>
        <h3 className="font-semibold text-[#0F2942]">Referencia con comparables publicados</h3>
        <p className="mt-1 text-sm leading-5 text-slate-600">
          Captura anuncios del mismo tipo publicados en los últimos 90 días. Se validan modelo, año,
          precio, fecha y enlace; el sistema no consulta ni verifica esos sitios automáticamente.
        </p>
      </div>

      <label className="flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={identityConfirmed}
          onChange={(event) => {
            setIdentityConfirmed(event.target.checked);
            setResult(null);
          }}
        />
        Confirmé la identidad del vehículo con documentación.
      </label>

      <div className="space-y-3">
        {comparables.map((item, index) => (
          <fieldset key={index} className="space-y-3 rounded-md border border-slate-200 bg-white p-3">
            <legend className="px-1 text-sm font-medium text-[#0F2942]">
              Comparable {index + 1}
            </legend>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Input aria-label={`Marca comparable ${index + 1}`} placeholder="Marca" value={item.make}
                onChange={(event) => updateComparable(index, "make", event.target.value)} />
              <Input aria-label={`Modelo comparable ${index + 1}`} placeholder="Modelo" value={item.model}
                onChange={(event) => updateComparable(index, "model", event.target.value)} />
              <Input aria-label={`Año comparable ${index + 1}`} type="number" min="1980" placeholder="Año"
                value={item.year} onChange={(event) => updateComparable(index, "year", event.target.value)} />
              <Input aria-label={`Versión comparable ${index + 1}`} placeholder="Versión (opcional)" value={item.version}
                onChange={(event) => updateComparable(index, "version", event.target.value)} />
              <Input aria-label={`Kilometraje comparable ${index + 1}`} type="number" min="0"
                placeholder="Kilometraje (opcional)" value={item.mileage}
                onChange={(event) => updateComparable(index, "mileage", event.target.value)} />
              <Input aria-label={`Precio comparable ${index + 1}`} type="number" min="1" step="1000"
                placeholder="Precio publicado (MXN)" value={item.price}
                onChange={(event) => updateComparable(index, "price", event.target.value)} />
              <Input aria-label={`Fecha de publicación comparable ${index + 1}`} type="date"
                value={item.publishedAt}
                onChange={(event) => updateComparable(index, "publishedAt", event.target.value)} />
              <Input aria-label={`Estado comparable ${index + 1}`} placeholder="Estado (opcional)" value={item.state}
                onChange={(event) => updateComparable(index, "state", event.target.value)} />
              <select aria-label={`Tipo de vendedor comparable ${index + 1}`}
                className="h-10 rounded-md border border-slate-300 bg-white px-3 text-sm"
                value={item.sellerType}
                onChange={(event) => updateComparable(index, "sellerType", event.target.value)}>
                {sellerTypes.map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <Input aria-label={`Enlace comparable ${index + 1}`} type="url" placeholder="https://..."
                className="sm:col-span-2 lg:col-span-3" value={item.url}
                onChange={(event) => updateComparable(index, "url", event.target.value)} />
            </div>
            <Button type="button" variant="ghost" size="sm" disabled={comparables.length <= 1}
              onClick={() => {
                setComparables((current) => current.filter((_, itemIndex) => itemIndex !== index));
                setResult(null);
              }}>
              <Trash2 className="mr-2 h-4 w-4" />Quitar comparable
            </Button>
          </fieldset>
        ))}
      </div>

      <Button type="button" variant="outline" disabled={comparables.length >= 50}
        onClick={() => setComparables((current) => [...current, emptyComparable()])}>
        <Plus className="mr-2 h-4 w-4" />Agregar comparable
      </Button>

      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <div className="space-y-1">
          <label htmlFor="condition-reserve" className="text-sm font-medium text-[#0F2942]">
            Reserva manual por condición/reparaciones (MXN)
          </label>
          <Input id="condition-reserve" type="number" min="0" step="1000"
            value={conditionReserve} onChange={(event) => {
              setConditionReserve(event.target.value);
              setResult(null);
            }} />
        </div>
        <Button type="button" className="brand-cta" disabled={loading} onClick={calculate}>
          {loading ? <><Loader2 className="h-4 w-4 animate-spin" />Calculando...</> : "Calcular referencia"}
        </Button>
      </div>

      {error && <p className="text-sm text-red-700" role="alert">{error}</p>}

      {result && (
        <div className="space-y-3 rounded-md border border-blue-200 bg-blue-50 p-4" aria-live="polite">
          <p className="font-semibold text-[#0F2942]">
            Comparables válidos: {result.includedCount}; confianza: {confidenceLabels[result.confidence] || "baja"}.
          </p>
          {result.suggestion ? (
            <>
              <p className="text-lg font-bold text-[#0F2942]">
                Precio de publicación sugerido: {money.format(result.suggestion.suggestedPrice)}
              </p>
              <p className="text-sm text-slate-700">
                Rango orientativo: {money.format(result.suggestion.lowerBound)} – {money.format(result.suggestion.upperBound)}.
                Mediana ponderada observada: {money.format(result.suggestion.referencePrice)} menos la reserva manual de {money.format(result.suggestion.reserve)}.
                En empate de pesos se elige la observación superior; banda fija de ±{money.format(result.suggestion.margin)}.
              </p>
              <p className="text-sm text-slate-700">
                Es una referencia para precio de anuncio, no un precio de cierre ni una valuación profesional.
                Confirma que los anuncios capturados sean comparables antes de aplicarlo.
              </p>
              <p className="text-sm text-slate-700">
                Precios comparables ajustados observados: {money.format(result.lowestComparable)} – {money.format(result.highestComparable)}.
                La similitud por kilometraje influye en el peso; no se inventa un ajuste monetario por kilometraje.
              </p>
              <Button type="button" variant="outline" onClick={() => onApplyPrice(result.suggestion.suggestedPrice)}>
                Usar {money.format(result.suggestion.suggestedPrice)} como precio del anuncio
              </Button>
              <details className="text-sm text-slate-700">
                <summary className="cursor-pointer font-medium">
                  Ver comparables usados ({result.comparables.length})
                </summary>
                <ul className="mt-2 space-y-1">
                  {result.comparables.map((item, index) => (
                    <li key={`${item.url}-${index}`}>
                      <a href={item.url} target="_blank" rel="noreferrer" className="underline">
                        {item.make} {item.model} {item.year}
                      </a>
                      {item.version ? ` ${item.version}` : ""}: {money.format(item.adjustedPrice)}
                      {item.mileage != null ? ` · ${Number(item.mileage).toLocaleString("es-MX")} km` : ""}
                      {` · publicado ${item.publishedAt}`}
                    </li>
                  ))}
                </ul>
              </details>
            </>
          ) : (
            <p className="text-sm text-slate-700">
              {result.suggestionReason === "condition_reserve_exceeds_reference"
                ? "La reserva por condición alcanza o supera la referencia; revisa el monto antes de sugerir un precio."
                : "No hay comparables válidos suficientes para sugerir un precio. Se requieren al menos 3."}
            </p>
          )}

          {result.excluded.length > 0 && (
            <details className="text-sm text-slate-700">
              <summary className="cursor-pointer font-medium">
                Comparables descartados ({result.excluded.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {result.excluded.map((item, index) => (
                  <li key={`${item.url}-${index}`}>
                    {item.url || "Sin enlace"}: {item.motivo}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
