"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { getLifecycleCars, restoreCarListing } from "@/actions/cars";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

const dateFormatter = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium" });

export default function ListingLifecycle() {
  const [listings, setListings] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [restoringId, setRestoringId] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await getLifecycleCars();
      if (!result.success) throw new Error(result.error || "No se pudieron cargar los avisos.");
      setListings(result.data);
      setError("");
    } catch (loadError) {
      setError(loadError.message || "No se pudieron cargar los avisos.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    window.addEventListener("car-listings-updated", refresh);
    return () => window.removeEventListener("car-listings-updated", refresh);
  }, [refresh]);

  const handleRestore = async (car) => {
    setRestoringId(car.id);
    try {
      const result = await restoreCarListing(car.id);
      if (result.success) {
        toast.success("Anuncio y fotos restaurados; comienza un nuevo periodo de 30 días.");
        await refresh();
      } else {
        toast.error(result.error || "No se pudo restaurar el anuncio.");
      }
    } catch (restoreError) {
      toast.error(restoreError.message || "No se pudo restaurar el anuncio.");
    } finally {
      setRestoringId(null);
    }
  };

  if (loading && listings.length === 0) return null;
  if (error) {
    return (
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>No se pudieron cargar los avisos</AlertTitle>
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }
  if (listings.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Avisos del ciclo de anuncios</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {listings.map((car) => {
          const title = `${car.make} ${car.model} ${car.year}`;
          let status;
          let detail;
          if (car.listingStatus === "TRASH") {
            status = "En papelera";
            detail = `Recuperable hasta ${dateFormatter.format(new Date(car.recoverUntil))}.`;
          } else if (car.listingStatus === "EXPIRED") {
            status = "Vencido";
            detail = `Oculto al público; pasa a papelera el ${dateFormatter.format(new Date(car.trashAt))}.`;
          } else {
            status = "Por vencer";
            detail = `Vence el ${dateFormatter.format(new Date(car.expiresAt))}.`;
          }

          return (
            <div key={car.id} className="flex flex-wrap items-center justify-between gap-3 rounded-md border p-3">
              <div>
                <p className="font-medium">{title} · {status}</p>
                <p className="text-sm text-muted-foreground">{detail}</p>
              </div>
              {car.listingStatus === "TRASH" && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={restoringId !== null}
                  onClick={() => handleRestore(car)}
                >
                  <RotateCcw className="mr-2 h-4 w-4" />
                  {restoringId === car.id ? "Restaurando..." : "Restaurar anuncio y fotos"}
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
