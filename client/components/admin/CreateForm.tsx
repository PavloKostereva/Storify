import * as React from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { geocodeAddress } from "@/lib/geocode";
import ImageUploader from "@/components/ui/ImageUploader";
import { PlusCircle, ChevronDown } from "lucide-react";
import { FeaturesSelector } from "@/components/ui/FeaturesSelector";
import { useMutation } from "@tanstack/react-query";
import api from "@/lib/axios";
import type { AxiosError } from "axios";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";

interface CreateFormProps {
  token: string;
  onCreated: () => void;
}

export default function CreateForm({ token, onCreated }: CreateFormProps) {
  const [title, setTitle] = React.useState("");
  const [subtitle, setSubtitle] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [sqm, setSqm] = React.useState("");
  const [image, setImage] = React.useState("");
  const [imagePreview, setImagePreview] = React.useState<string | null>(null);
  const [address, setAddress] = React.useState("");
  const [lat, setLat] = React.useState("");
  const [lng, setLng] = React.useState("");
  const [features, setFeatures] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isOpen, setIsOpen] = React.useState(false);

  const createMutation = useMutation<
    { ok: boolean },
    AxiosError,
    {
      title: string;
      subtitle: string;
      priceperday: number;
      image: string | null;
      address: string | null;
      latitude: number;
      longitude: number;
      sqm: number | null;
      features: string | null;
      description: string | null;
      type: string;
    }
  >({
    mutationFn: async (data) => {
      const response = await api.post("/admin/listings", data, {
        headers: { "x-admin-token": token },
      });
      return response.data;
    },
    onSuccess: () => {
      toast.success("Created");
      setTitle("");
      setSubtitle("");
      setPrice("");
      setSqm("");
      setImage("");
      setImagePreview(null);
      setAddress("");
      setLat("");
      setLng("");
      setFeatures("");
      setDescription("");
      onCreated();
    },
    onError: (error: AxiosError) => {
      const errorMessage =
        error.response?.data && typeof error.response.data === "object"
          ? (error.response.data as { error?: string }).error ||
            error.message ||
            "Failed to create listing"
          : error.message || "Failed to create listing";
      toast.error(errorMessage);
    },
  });

  const submit = React.useCallback(
    async (e: React.FormEvent) => {
      e.preventDefault();
      if (!title || !subtitle || !price)
        return toast.error("Title, subtitle and price/day are required");

      let latitude: number | undefined = lat ? Number(lat) : undefined;
      let longitude: number | undefined = lng ? Number(lng) : undefined;
      try {
        if ((!latitude || !longitude) && address) {
          const g = await geocodeAddress(address);
          if (g) {
            latitude = g.latitude;
            longitude = g.longitude;
          }
        }
      } catch {}
      if (!latitude || !longitude)
        return toast.error("Provide lat/lng or a valid address");

      // Use mutation with admin token
      createMutation.mutate({
        title,
        subtitle,
        priceperday: Math.round((Number(price) / 30) * 100) / 100,
        image: image || null,
        address: address || null,
        latitude,
        longitude,
        sqm: sqm ? Number(sqm) : null,
        features: features || null,
        description: description || null,
        type: "self-storage",
      });
    },
    [
      title,
      subtitle,
      price,
      lat,
      lng,
      address,
      sqm,
      image,
      features,
      description,
      createMutation,
    ],
  );

  return (
    <Card className="overflow-hidden">
      <Collapsible open={isOpen} onOpenChange={setIsOpen}>
        <CollapsibleTrigger asChild>
          <CardHeader className="bg-primary/5 p-4 sm:p-6 border-b cursor-pointer hover:bg-primary/10 transition-colors min-h-[60px] flex items-center">
            <CardTitle className="text-lg flex items-center justify-between w-full">
              <div className="flex items-center gap-3">
                <PlusCircle className="h-5 w-5 flex-shrink-0" />
                <span className="flex items-center">
                  Create New Self-Storage Listing
                </span>
              </div>
              <ChevronDown
                className={`h-5 w-5 flex-shrink-0 transition-transform duration-200 ${
                  isOpen ? "transform rotate-180" : ""
                }`}
              />
            </CardTitle>
          </CardHeader>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <CardContent className="pt-4">
            <form
              onSubmit={submit}
              className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-6 items-end"
            >
              <div className="md:col-span-2">
                <Label htmlFor="title">Title</Label>
                <Input
                  id="title"
                  name="title"
                  autoComplete="off"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Indoor Self-Storage Unit"
                />
                <Label htmlFor="subtitle">Subtitle</Label>
                <Input
                  id="subtitle"
                  name="subtitle"
                  autoComplete="off"
                  value={subtitle}
                  onChange={(e) => setSubtitle(e.target.value)}
                  placeholder="Short description (e.g. Climate controlled)"
                />
              </div>
              <div>
                <Label htmlFor="price">Price/month</Label>
                <Input
                  id="price"
                  name="price"
                  type="number"
                  autoComplete="off"
                  min="1"
                  step="0.01"
                  placeholder="1200"
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="sqm">m²</Label>
                <Input
                  id="sqm"
                  name="sqm"
                  type="number"
                  autoComplete="off"
                  min="0"
                  step="0.1"
                  placeholder="10"
                  value={sqm}
                  onChange={(e) => setSqm(e.target.value)}
                />
              </div>
              <div className="md:col-span-2 space-y-2">
                <Label>Photo</Label>
                <ImageUploader
                  value={image}
                  previewUrl={imagePreview}
                  onChange={(storagePath, signedUrl) => {
                    setImage(storagePath || "");
                    setImagePreview(signedUrl || null);
                  }}
                />
                <Label htmlFor="imageUrl">Or Image URL</Label>
                <Input
                  id="imageUrl"
                  name="imageUrl"
                  type="url"
                  autoComplete="off"
                  value={image}
                  onChange={(e) => setImage(e.target.value)}
                  placeholder="https://..."
                />
              </div>
              <div className="md:col-span-6">
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  name="address"
                  autoComplete="street-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="123 Main St, City"
                />
              </div>
              <div className="md:col-span-6">
                <FeaturesSelector
                  value={features}
                  onChange={setFeatures}
                  label="Features"
                />
              </div>
              <div className="md:col-span-6">
                <Label htmlFor="description">About this space</Label>
                <Textarea
                  id="description"
                  name="description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Write more details about the storage space..."
                  rows={4}
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="lat">Lat</Label>
                <Input
                  id="lat"
                  name="lat"
                  type="number"
                  autoComplete="off"
                  step="0.000001"
                  value={lat}
                  onChange={(e) => setLat(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="lng">Lng</Label>
                <Input
                  id="lng"
                  name="lng"
                  type="number"
                  autoComplete="off"
                  step="0.000001"
                  value={lng}
                  onChange={(e) => setLng(e.target.value)}
                />
              </div>
              <div>
                <Button type="submit" disabled={createMutation.isPending}>
                  {createMutation.isPending ? "Creating…" : "Add"}
                </Button>
              </div>
            </form>
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}
