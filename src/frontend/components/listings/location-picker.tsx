"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState, useTransition } from "react";
import type { Map as MapLibreMap, Marker } from "maplibre-gl";
import { Loader2, MapPin, Sparkles, Trash2 } from "lucide-react";
import { loadStreetMap } from "@/frontend/components/explore/map-style";
import { Button } from "@/frontend/components/ui/button";
import { suggestListingPin } from "@/backend/listings/actions";
import { PIN_BOUNDS } from "@/shared/validation/listing";

/** Roughly the middle of Abuja, for a listing with no district chosen yet. */
const ABUJA: [number, number] = [9.0579, 7.4951];

const PIN_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path fill="#D4A437" stroke="#111" stroke-width="1.2" d="M12 22s7-6.1 7-12a7 7 0 1 0-14 0c0 5.9 7 12 7 12z"/><circle cx="12" cy="10" r="2.6" fill="#111"/></svg>';

type Props = {
  organizationId: string;
  districtId: string;
  /** [latitude, longitude] of the chosen district, to open the map there. */
  districtCentre: [number, number] | null;
  address: string;
  /** The saved exact pin, [latitude, longitude]. */
  initialPin?: [number, number];
  /** True when the server has a Google key for address suggestions. */
  canSuggest: boolean;
  error?: string;
};

/**
 * Where the listing is (migration 29): the agent taps or drags a pin onto the
 * home. The listing's team and people with a confirmed physical inspection (migration 44)
 * see this exact spot; SnapMap shows other visitors a
 * point 150-350 m away. Optional: a listing without a pin just isn't on the map.
 */
export function LocationPicker({ organizationId, districtId, districtCentre, address, initialPin, canSuggest, error }: Props) {
  const [pin, setPin] = useState<[number, number] | null>(initialPin ?? null);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [note, setNote] = useState<string>();
  const [suggesting, startSuggest] = useTransition();
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const markerClass = useRef<typeof Marker | null>(null);
  const pinRef = useRef(pin);
  pinRef.current = pin;

  // Start the map when the agent opens it.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const start = pinRef.current ?? districtCentre ?? ABUJA;
    loadStreetMap()
      .then(({ ml, style }) => {
        if (cancelled || !container.current) return;
        markerClass.current = ml.Marker;
        const map = new ml.Map({
          container: container.current,
          style,
          center: [start[1], start[0]],
          zoom: pinRef.current ? 16 : districtCentre ? 14.5 : 11.5,
          minZoom: 9,
          maxZoom: 18.5,
          maxBounds: [PIN_BOUNDS.west, PIN_BOUNDS.south, PIN_BOUNDS.east, PIN_BOUNDS.north],
          renderWorldCopies: false,
          dragRotate: false,
          pitchWithRotate: false,
          attributionControl: { compact: true },
        });
        map.getContainer().setAttribute("aria-label", "Map for placing the listing's pin. Tap where the home is, or drag the pin.");
        map.touchZoomRotate.disableRotation();
        map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
        map.on("click", (e) => setPin([e.lngLat.lat, e.lngLat.lng]));
        map.on("error", (e) => {
          if (!map.isStyleLoaded()) {
            console.warn("listing map unavailable", e.error);
            setFailed(true);
          }
        });
        mapRef.current = map;
        placeMarker(pinRef.current);
      })
      .catch((why) => {
        console.warn("listing map unavailable", why);
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
      markerRef.current?.remove();
      markerRef.current = null;
      mapRef.current?.remove();
      mapRef.current = null;
    };
    // Starts once per opening; the district and pin are followed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // The marker follows the pin.
  useEffect(() => placeMarker(pin), [pin]);

  // A new district moves the map there while no pin is placed.
  useEffect(() => {
    if (!pinRef.current && districtCentre) mapRef.current?.flyTo({ center: [districtCentre[1], districtCentre[0]], zoom: 14.5, duration: 700 });
  }, [districtCentre]);

  function placeMarker(point: [number, number] | null) {
    const map = mapRef.current;
    const MarkerCtor = markerClass.current;
    if (!map || !MarkerCtor) return;
    if (!point) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const element = document.createElement("span");
      element.className = "block cursor-grab drop-shadow-lg";
      element.innerHTML = PIN_SVG;
      const marker = new MarkerCtor({ element, anchor: "bottom", draggable: true });
      marker.on("dragend", () => {
        const at = marker.getLngLat();
        setPin([at.lat, at.lng]);
      });
      markerRef.current = marker.setLngLat([point[1], point[0]]).addTo(map);
    } else {
      markerRef.current.setLngLat([point[1], point[0]]);
    }
  }

  function suggest() {
    setNote(undefined);
    startSuggest(async () => {
      const result = await suggestListingPin({ organizationId, districtId, address });
      if (!result.ok) {
        setNote(result.message);
        return;
      }
      setPin([result.lat, result.lng]);
      setOpen(true);
      mapRef.current?.flyTo({ center: [result.lng, result.lat], zoom: result.rough ? 15 : 17, duration: 700 });
      setNote(
        result.rough
          ? "Google only found the area, not the street. Drag the pin onto the home."
          : "Suggested from the address. Check it's on the right building and drag it if not."
      );
    });
  }

  return (
    <div className="space-y-3">
      <input type="hidden" name="pinLat" value={pin ? pin[0].toFixed(6) : ""} />
      <input type="hidden" name="pinLng" value={pin ? pin[1].toFixed(6) : ""} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold">Pin on the map (optional)</p>
          <p className="text-sm text-muted-foreground">
            {pin ? "Pin placed." : "No pin yet: this listing won't show on SnapMap."} Visitors see an approximate spot, 150 to 350 m away. The exact
            pin is only for your team, and for a customer and their assistant once a physical inspection is confirmed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {canSuggest && (
            <Button type="button" variant="outline" size="sm" onClick={suggest} disabled={suggesting}>
              {suggesting ? <Loader2 className="animate-spin" aria-hidden="true" /> : <Sparkles aria-hidden="true" />} Suggest from address
            </Button>
          )}
          {!open && (
            <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
              <MapPin aria-hidden="true" /> {pin ? "Move the pin" : "Place the pin"}
            </Button>
          )}
          {pin && (
            <Button type="button" variant="ghost" size="sm" onClick={() => setPin(null)}>
              <Trash2 aria-hidden="true" /> Remove pin
            </Button>
          )}
        </div>
      </div>

      {note && (
        <p className="text-sm text-muted-foreground" role="status">
          {note}
        </p>
      )}
      {error && (
        <p className="text-sm font-medium text-destructive" role="alert">
          {error}
        </p>
      )}

      {open &&
        (failed ? (
          <p className="rounded-lg border bg-muted p-4 text-sm text-muted-foreground">
            The map can&apos;t load on this device right now. You can save the listing without a pin and add it later.
          </p>
        ) : (
          <div className="space-y-1">
            <div ref={container} className="h-72 overflow-hidden rounded-lg border bg-[#26231f] sm:h-80" />
            <p className="text-xs text-muted-foreground">Tap where the home is, or drag the pin. Zoom in to find the right building.</p>
          </div>
        ))}
    </div>
  );
}
