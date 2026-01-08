export type Listing = {
  id: string;
  title: string;
  subtitle: string;
  pricePerDay: number;
  image: string;
  rating: number;
  reviews: number;
  badge?: string;
  sqm?: number;
  features?: string;
  latitude?: number;
  longitude?: number;
  address?: string;
  category?: "private" | "self-storage";
};

export const seedListings: Listing[] = [
  {
    id: "l1",
    title: "Climate‑Controlled Storage Unit",
    subtitle: "Ideal for sensitive items",
    pricePerDay: 59,
    image:
      "https://images.unsplash.com/photo-1580089056076-8a56f98cc5ac?q=80&w=1600&auto=format&fit=crop",
    rating: 4.9,
    reviews: 321,
    badge: "Popular",
    sqm: 12,
    features: "Climate controlled",
    latitude: 37.7749,
    longitude: -122.4194,
    address: "San Francisco, CA",
    category: "self-storage",
  },
  {
    id: "l2",
    title: "Indoor Self‑Storage Unit",
    subtitle: "Easy access, 24/7 CCTV",
    pricePerDay: 39,
    image:
      "https://images.unsplash.com/photo-1582582621959-48d6f8f1d9c7?q=80&w=1600&auto=format&fit=crop",
    rating: 4.8,
    reviews: 188,
    sqm: 12,
    features: "Lockers",
    latitude: 37.8044,
    longitude: -122.2711,
    address: "Oakland, CA",
    category: "self-storage",
  },
  {
    id: "l3",
    title: "Compact Storage Locker",
    subtitle: "Perfect for boxes & gear",
    pricePerDay: 29,
    image:
      "https://images.unsplash.com/photo-1519710164239-da123dc03ef4?q=80&w=1600&auto=format&fit=crop",
    rating: 4.7,
    reviews: 240,
    sqm: 8,
    features: "Climate",
    latitude: 37.76,
    longitude: -122.435,
    address: "Mission District, SF",
    category: "private",
  },
];
