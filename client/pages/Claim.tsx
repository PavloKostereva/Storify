import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { GhostListingResponse, ClaimGhostListingResponse } from "@shared/api";
import { useApiQuery } from "@/hooks/useApiQuery";
import { useMutation } from "@tanstack/react-query";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Lock,
  Edit,
  Upload,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Camera,
  Clock,
} from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import SecureImage from "@/components/ui/SecureImage";
import { useAuth } from "@/context/AuthContext";
import { cn, generateUUID } from "@/lib/utils";
import AuthModal from "@/components/AuthModal";

export default function Claim() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, setOpenAuth, openAuth } = useAuth();
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [listing, setListing] = useState<GhostListingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [_errorCode, setErrorCode] = useState<string | null>(null);

  // Form state
  const [customerPrice, setCustomerPrice] = useState("");
  const [customerImages, setCustomerImages] = useState<File[]>([]);
  const [imagePreviews, setImagePreviews] = useState<
    { file: File; preview: string; id: string }[]
  >([]);
  const [customerEmail, setCustomerEmail] = useState("");
  const [priceError, setPriceError] = useState<string | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);

  // React Query mutation for claiming ghost listing
  const claimMutation = useMutation<
    ClaimGhostListingResponse,
    Error,
    {
      token: string;
      customerPrice: string;
      customerImages: File[];
      customerEmail: string;
    }
  >({
    mutationFn: async (variables) => {
      const formData = new FormData();
      formData.append("customerPrice", variables.customerPrice.trim());
      variables.customerImages.forEach((image) => {
        formData.append("customerImages", image);
      });
      if (variables.customerEmail) {
        formData.append("customerEmail", variables.customerEmail.trim());
      }

      const response = await fetch(
        `/api/ghost-listings/${variables.token}/claim`,
        {
          method: "POST",
          body: formData,
        },
      );

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || "Failed to submit claim");
      }

      return await response.json();
    },
    onSuccess: (data) => {
      if (!data.success) {
        setSubmitError(data.error || "Failed to submit claim");
        setSubmitting(false);
        return;
      }

      // Success! Clear saved form data
      if (token) {
        localStorage.removeItem(`claim_form_price_${token}`);
        localStorage.removeItem(`claim_form_previews_${token}`);
      }
      setSubmitSuccess(true);

      // Redirect to success page after a short delay
      setTimeout(() => {
        navigate(`/claim/success/${data.claimId || "unknown"}`);
      }, 2000);
    },
    onError: (err) => {
      console.error("Error submitting claim:", err);
      const errorMessage =
        err instanceof Error ? err.message : "Network error. Please try again.";
      setSubmitError(errorMessage);
      setSubmitting(false);
    },
  });
  const MAX_IMAGES = 10; // Maximum number of photos

  // Set customer email from authenticated user session
  useEffect(() => {
    if (user?.email) {
      setCustomerEmail(user.email);
    }
  }, [user]);

  // Save claim token as referral code when user visits claim page
  useEffect(() => {
    if (token && typeof window !== "undefined") {
      // Save claim token as referral code so it gets saved to referred_by during registration
      // Use "CLAIM:" prefix to identify it as a claim token
      try {
        const existingReferralCode = localStorage.getItem("referral_code");
        // Only set if there's no existing referral code (don't overwrite existing ref codes)
        if (!existingReferralCode) {
          const claimTokenRef = `CLAIM:${token.toUpperCase()}`;
          localStorage.setItem("referral_code", claimTokenRef);
        }
      } catch (e) {
        console.error("Failed to save claim token as referral code:", e);
        // e is used in console.error
        // Error is used in console.error, so we keep it
      }
    }
  }, [token]);

  // Restore form data from localStorage after authentication
  useEffect(() => {
    if (user && token) {
      try {
        const savedPrice = localStorage.getItem(`claim_form_price_${token}`);
        const savedPreviews = localStorage.getItem(
          `claim_form_previews_${token}`,
        );

        if (savedPrice) {
          setCustomerPrice(savedPrice);
        }

        if (savedPreviews) {
          const previews = JSON.parse(savedPreviews) as Array<{
            preview: string;
            id: string;
            fileName: string;
            fileType: string;
          }>;

          // Convert base64 previews back to File objects
          const restoredPreviews: Array<{
            file: File;
            preview: string;
            id: string;
          }> = [];
          const restoredFiles: File[] = [];

          previews.forEach((preview) => {
            // Convert base64 to Blob then to File
            const byteString = atob(preview.preview.split(",")[1]);
            const mimeString = preview.preview
              .split(",")[0]
              .split(":")[1]
              .split(";")[0];
            const ab = new ArrayBuffer(byteString.length);
            const ia = new Uint8Array(ab);
            for (let i = 0; i < byteString.length; i++) {
              ia[i] = byteString.charCodeAt(i);
            }
            const blob = new Blob([ab], { type: mimeString });
            const file = new File([blob], preview.fileName, {
              type: preview.fileType,
            });

            restoredFiles.push(file);
            restoredPreviews.push({
              file,
              preview: preview.preview,
              id: preview.id,
            });
          });

          setCustomerImages(restoredFiles);
          setImagePreviews(restoredPreviews);
        }
      } catch (error) {
        console.error("Error restoring form data:", error);
      }
    }
  }, [user, token]);

  // Save current path on mount (in case user navigates here directly)
  useEffect(() => {
    if (token && typeof window !== "undefined") {
      const currentPath = window.location.pathname;
      if (
        currentPath &&
        currentPath !== "/" &&
        currentPath !== "/auth/v1/callback"
      ) {
        localStorage.setItem("auth_redirect_path", currentPath);
      }
    }
  }, [token]);

  // Auto-submit form after successful authentication and data restoration
  useEffect(() => {
    if (
      user &&
      customerPrice &&
      customerImages.length > 0 &&
      imagePreviews.length > 0 &&
      !submitting &&
      !submitSuccess
    ) {
      // Check if we have pending form data to submit
      const pendingSubmit = localStorage.getItem("claim_pending_submit");
      if (pendingSubmit === "true") {
        localStorage.removeItem("claim_pending_submit");
        // Small delay to ensure everything is ready (form data restored, state updated)
        setTimeout(() => {
          // Trigger form submission by clicking the submit button
          const submitButton = document.querySelector(
            'button[type="submit"]',
          ) as HTMLButtonElement;
          if (submitButton && !submitButton.disabled) {
            submitButton.click();
          }
        }, 800);
      }
    }
  }, [
    user,
    customerPrice,
    customerImages.length,
    imagePreviews.length,
    submitting,
    submitSuccess,
  ]);

  // Clear pending submit and form data if auth modal is closed without authentication
  useEffect(() => {
    if (!openAuth && !user && token) {
      // If auth modal was closed and user is still not authenticated, clear pending submit
      const pendingSubmit = localStorage.getItem("claim_pending_submit");
      if (pendingSubmit === "true") {
        // Only clear if it was set recently (within last minute)
        // This prevents clearing if user navigates away and comes back
        setTimeout(() => {
          if (!user) {
            localStorage.removeItem("claim_pending_submit");
            localStorage.removeItem(`claim_form_price_${token}`);
            localStorage.removeItem(`claim_form_previews_${token}`);
          }
        }, 1000);
      }
    }
  }, [openAuth, user, token]);

  // React Query for fetching ghost listing data
  const {
    data: listingData,
    isLoading: queryLoading,
    error: queryError,
  } = useApiQuery<GhostListingResponse>(
    ["ghost-listing", token],
    `/ghost-listings/${token}`,
    {
      enabled: !!token,
      retry: 1,
      staleTime: 30000,
      throwOnError: false,
    },
  );

  // Handle listing data and errors
  useEffect(() => {
    if (!token) {
      setError("Invalid token");
      setErrorCode("MISSING_TOKEN");
      setLoading(false);
      return;
    }

    if (queryLoading) {
      setLoading(true);
      return;
    }

    if (queryError) {
      // Try to extract error data from response
      const errorData =
        (
          queryError as {
            response?: { data?: { message?: string; code?: string } };
          }
        )?.response?.data || {};
      setError(errorData.message || "Network error. Please try again.");
      setErrorCode(errorData.code || "NETWORK_ERROR");

      // Handle specific error codes
      if (errorData.code === "EXPIRED") {
        navigate(`/claim/expired?token=${token}`);
        return;
      }
      if (errorData.code === "ALREADY_CLAIMED") {
        navigate(`/claim/already-claimed?token=${token}`);
        return;
      }
      setLoading(false);
      return;
    }

    if (listingData) {
      setListing(listingData);
      setError(null);
      setLoading(false);
    }
  }, [token, navigate, listingData, queryLoading, queryError]);

  // Handle image selection (multiple files)
  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fileArray = Array.from(files);

    // Check if adding these files would exceed the limit
    if (customerImages.length + fileArray.length > MAX_IMAGES) {
      setImageError(
        `Maximum ${MAX_IMAGES} photos allowed. You can add ${MAX_IMAGES - customerImages.length} more.`,
      );
      return;
    }

    // Validate all files first
    const validFiles: File[] = [];
    for (const file of fileArray) {
      // Validate file type
      if (!file.type.startsWith("image/")) {
        setImageError(
          `${file.name}: Please select an image file (JPG, PNG, or WebP)`,
        );
        return;
      }

      // Validate file size (5MB max)
      const MAX_SIZE = 5 * 1024 * 1024; // 5MB
      if (file.size > MAX_SIZE) {
        setImageError(`${file.name}: Image must be less than 5MB`);
        return;
      }

      validFiles.push(file);
    }

    // Create previews for all valid files
    const previewPromises = validFiles.map((file) => {
      return new Promise<{ file: File; preview: string; id: string }>(
        (resolve) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            resolve({
              file,
              preview: reader.result as string,
              id: generateUUID(),
            });
          };
          reader.readAsDataURL(file);
        },
      );
    });

    try {
      const newPreviews = await Promise.all(previewPromises);

      // Update state with all new files and previews
      setImagePreviews((prev) => [...prev, ...newPreviews]);
      setCustomerImages((prev) => [...prev, ...validFiles]);
      setImageError(null);
    } catch (err) {
      console.error("Error creating previews:", err);
      setImageError("Failed to create image previews");
    }
  };

  // Handle drag and drop
  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    // Convert FileList to array and create a fake event
    const fileArray = Array.from(files);
    const fakeEvent = {
      target: { files: fileArray },
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    await handleImageChange(fakeEvent);
  };

  // Remove a specific image
  const removeImage = (id: string) => {
    setImagePreviews((prev) => {
      const updated = prev.filter((p) => p.id !== id);
      setCustomerImages((prevFiles) => {
        const toRemove = prev.find((p) => p.id === id);
        if (toRemove) {
          return prevFiles.filter((f) => f !== toRemove.file);
        }
        return prevFiles;
      });
      return updated;
    });
  };

  // Validate price format
  const validatePrice = (price: string): boolean => {
    if (!price.trim()) {
      setPriceError("Price is required");
      return false;
    }

    // Price format: £50pw, £100/month, £1200, etc.
    const pricePattern = /^£?\d+([.,]\d{2})?(\/(pw|week|month|day))?$/i;
    if (!pricePattern.test(price.trim())) {
      setPriceError(
        "Invalid price format. Use format like: £50pw, £100/month, or £1200",
      );
      return false;
    }

    setPriceError(null);
    return true;
  };

  // Handle form submission
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // Reset errors
    setSubmitError(null);

    // Validate
    if (!validatePrice(customerPrice)) {
      return;
    }

    if (customerImages.length === 0) {
      setImageError("Please upload at least one photo");
      return;
    }

    if (!token) {
      setSubmitError("Invalid token");
      return;
    }

    // Check if user is authenticated - if not, show auth modal and save form state
    if (!user) {
      // Save form state to localStorage for restoration after auth
      if (token) {
        localStorage.setItem("claim_pending_submit", "true");
        localStorage.setItem(`claim_form_price_${token}`, customerPrice);

        // Save image previews as base64 (since File objects can't be stored)
        const previewsToSave = imagePreviews.map((preview) => ({
          preview: preview.preview,
          id: preview.id,
          fileName: preview.file.name,
          fileType: preview.file.type,
        }));
        localStorage.setItem(
          `claim_form_previews_${token}`,
          JSON.stringify(previewsToSave),
        );
      }
      // Open auth modal
      setOpenAuth(true);
      return;
    }

    if (!token) {
      setSubmitError("Invalid token");
      return;
    }

    setSubmitting(true);

    // Always include email from authenticated user or form
    const emailToSend = customerEmail || user?.email || "";

    claimMutation.mutate({
      token,
      customerPrice,
      customerImages,
      customerEmail: emailToSend,
    });
  };

  // Loading state
  if (loading) {
    return (
      <div className="container py-8 sm:py-12 max-w-3xl mx-auto px-4">
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  // Error state (if not redirected)
  if (error && !listing) {
    return (
      <div className="container py-8 sm:py-12 max-w-3xl mx-auto px-4">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-destructive" />
              Error Loading Listing
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert variant="destructive">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
            <Button
              onClick={() => window.location.reload()}
              className="mt-4"
              variant="outline"
            >
              Retry
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!listing) {
    return null;
  }

  // Check if user is authenticated
  const isAuthenticated = !!user;
  const showAuthModal = openAuth && !isAuthenticated;

  return (
    <>
      {/* Auth Modal - Always render but controlled by openAuth state */}
      <AuthModal />

      {/* Main Content with Blur Effect when auth modal is shown */}
      <div
        className={cn(
          "w-full py-6 sm:py-8 px-4 sm:px-6 lg:px-8 xl:px-12 transition-all duration-500",
          showAuthModal && "pointer-events-none select-none relative",
        )}
        style={
          showAuthModal
            ? {
                filter: "blur(12px)",
                WebkitFilter: "blur(12px)",
                opacity: 0.7,
              }
            : {}
        }
      >
        <div className="space-y-4">
          {/* Header */}
          <div className="text-center space-y-2 pb-3 max-w-[1400px] mx-auto">
            <div className="inline-flex items-center justify-center w-12 h-12 rounded-full bg-gradient-to-br from-primary/20 to-primary/5 mb-1">
              <Edit className="h-6 w-6 text-primary" />
            </div>
            <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight bg-gradient-to-r from-foreground to-foreground/80 bg-clip-text text-transparent">
              Claim Your Listing
            </h1>
            <p className="text-muted-foreground text-sm lg:text-base max-w-md mx-auto">
              Complete your listing details to get started
            </p>
          </div>

          {submitSuccess ? (
            <Card className="border-primary/20 shadow-lg">
              <CardContent className="pt-6">
                <div className="flex items-center gap-3 mb-4">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                    <Clock className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg text-foreground">
                      Application Submitted for Review
                    </h3>
                    <p className="text-sm text-muted-foreground">
                      Your application is pending administrator approval.
                      Redirecting...
                    </p>
                  </div>
                </div>
                <div className="rounded-lg border border-border bg-card p-4 mt-4">
                  <div className="flex items-start gap-3">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold text-foreground mb-1">
                        Important
                      </p>
                      <p className="text-sm text-muted-foreground leading-relaxed">
                        Please wait for the administrator to approve your
                        application. After approval, your listing will appear in
                        the general list and in the &quot;My Listings&quot;
                        section with &quot;Approved&quot; status.
                      </p>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="space-y-4 max-w-[1400px] mx-auto"
            >
              {/* Two Column Layout for Desktop */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Pre-filled Listing Details */}
                <Card className="border-border/50 shadow-md hover:shadow-lg transition-shadow bg-card/50 backdrop-blur-sm h-fit">
                  <CardHeader className="bg-gradient-to-r from-muted/50 via-muted/30 to-muted/50 border-b border-border/50 p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted shadow-sm">
                        <Lock className="h-5 w-5 text-muted-foreground" />
                      </div>
                      <div className="flex-1">
                        <CardTitle className="text-lg font-semibold text-foreground">
                          Listing Details (Pre-filled)
                        </CardTitle>
                        <CardDescription className="text-sm mt-0.5">
                          Cannot be edited
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4 p-5">
                    <div>
                      <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                        Title
                      </Label>
                      <Input
                        value={listing.title}
                        readOnly
                        className="h-10 bg-muted/50 cursor-not-allowed border-muted/50 text-foreground/90 text-sm"
                      />
                    </div>

                    <div>
                      <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                        Description
                      </Label>
                      <Textarea
                        value={listing.description}
                        readOnly
                        className="bg-muted/50 cursor-not-allowed min-h-[100px] max-h-[140px] border-muted/50 resize-none text-foreground/90 leading-relaxed text-sm"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                          Location
                        </Label>
                        <Input
                          value={listing.location}
                          readOnly
                          className="h-10 bg-muted/50 cursor-not-allowed border-muted/50 text-foreground/90 text-sm"
                        />
                      </div>

                      {listing.size && (
                        <div>
                          <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                            Size
                          </Label>
                          <Input
                            value={listing.size}
                            readOnly
                            className="h-10 bg-muted/50 cursor-not-allowed border-muted/50 text-foreground/90 text-sm"
                          />
                        </div>
                      )}
                    </div>

                    <div>
                      <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                        Original Price
                      </Label>
                      <Input
                        value={listing.originalPrice}
                        readOnly
                        className="h-10 bg-muted/50 cursor-not-allowed border-muted/50 font-semibold text-primary text-sm"
                      />
                    </div>

                    {listing.originalImageUrl && (
                      <div>
                        <Label className="text-sm font-semibold mb-2 block text-foreground/90">
                          Original Image
                        </Label>
                        <div className="relative w-full aspect-video rounded-lg overflow-hidden border border-border/50 bg-muted/30 shadow-md group">
                          <SecureImage
                            src={listing.originalImageUrl}
                            alt="Original listing"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src =
                                "/placeholder.svg";
                            }}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/30 via-transparent to-transparent pointer-events-none" />
                        </div>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Editable Fields */}
                <Card className="border-primary/30 shadow-xl hover:shadow-2xl transition-all bg-gradient-to-br from-card via-card to-primary/5 h-fit">
                  <CardHeader className="bg-gradient-to-r from-primary/10 via-primary/5 to-primary/10 border-b border-primary/20 p-5">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/20 shadow-sm">
                        <Edit className="h-5 w-5 text-primary" />
                      </div>
                      <div className="flex-1">
                        <CardTitle className="text-lg font-semibold text-foreground">
                          Your Information (Editable)
                        </CardTitle>
                        <CardDescription className="text-sm mt-0.5">
                          Provide price and photos
                        </CardDescription>
                      </div>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5 p-5">
                    {/* Price Input */}
                    <div>
                      <Label
                        htmlFor="customerPrice"
                        className="flex items-center gap-2 text-sm font-semibold mb-2 text-foreground/90"
                      >
                        Your Price <span className="text-destructive">*</span>
                      </Label>
                      <Input
                        id="customerPrice"
                        value={customerPrice}
                        onChange={(e) => {
                          setCustomerPrice(e.target.value);
                          if (priceError) validatePrice(e.target.value);
                        }}
                        placeholder="e.g., £50pw, £100/month, £1200"
                        className={cn(
                          "text-sm h-10 border-2 transition-all",
                          priceError
                            ? "border-destructive focus-visible:ring-destructive"
                            : "border-border focus-visible:border-primary focus-visible:ring-primary/20",
                        )}
                      />
                      {priceError && (
                        <Alert
                          variant="destructive"
                          className="mt-1.5 text-xs py-1.5"
                        >
                          <AlertCircle className="h-3 w-3" />
                          <AlertDescription className="text-xs">
                            {priceError}
                          </AlertDescription>
                        </Alert>
                      )}
                      {!priceError && (
                        <p className="text-xs text-muted-foreground mt-1">
                          Format: £50pw, £100/month, or £1200
                        </p>
                      )}
                    </div>

                    {/* Image Upload */}
                    <div>
                      <Label
                        htmlFor="customerImage"
                        className="flex items-center gap-2 mb-2 text-xs font-semibold text-foreground/90"
                      >
                        Your Photos <span className="text-destructive">*</span>
                        {imagePreviews.length > 0 && (
                          <span className="text-xs text-muted-foreground font-normal">
                            ({imagePreviews.length} selected)
                          </span>
                        )}
                      </Label>

                      {/* File Input (hidden) */}
                      <Input
                        id="customerImage"
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        onChange={handleImageChange}
                        multiple
                        className="hidden"
                      />

                      {imagePreviews.length > 0 ? (
                        <div className="space-y-3">
                          {/* Photo Grid */}
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[300px] overflow-y-auto">
                            {imagePreviews.map((item) => (
                              <div
                                key={item.id}
                                className="relative aspect-square rounded-lg overflow-hidden border-2 border-primary/20 bg-muted/50 shadow-md group"
                              >
                                <img
                                  src={item.preview}
                                  alt={`Preview ${item.file.name}`}
                                  className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                                />
                                <Button
                                  type="button"
                                  variant="destructive"
                                  size="icon"
                                  className="absolute top-2 right-2 h-7 w-7 opacity-0 group-hover:opacity-100 transition-opacity shadow-lg z-10"
                                  onClick={() => removeImage(item.id)}
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </div>
                            ))}
                          </div>

                          {/* Add More Button */}
                          {customerImages.length < MAX_IMAGES && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                document
                                  .getElementById("customerImage")
                                  ?.click()
                              }
                              className="w-full text-sm h-9"
                            >
                              <Camera className="h-4 w-4 mr-2" />
                              Add More Photos ({customerImages.length}/
                              {MAX_IMAGES})
                            </Button>
                          )}
                          {customerImages.length >= MAX_IMAGES && (
                            <p className="text-sm text-center text-muted-foreground py-1">
                              Maximum {MAX_IMAGES} photos reached
                            </p>
                          )}
                        </div>
                      ) : (
                        <div
                          className={cn(
                            "relative w-full aspect-video rounded-xl border-2 border-dashed transition-all cursor-pointer group shadow-lg hover:shadow-xl",
                            imageError
                              ? "border-destructive bg-destructive/5 hover:bg-destructive/10 hover:border-destructive"
                              : "border-primary/30 bg-gradient-to-br from-muted/40 via-muted/30 to-muted/40 hover:bg-gradient-to-br hover:from-primary/10 hover:via-muted/40 hover:to-primary/10 hover:border-primary/50",
                          )}
                          onClick={() =>
                            document.getElementById("customerImage")?.click()
                          }
                          onDragOver={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                          }}
                          onDrop={handleDrop}
                        >
                          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                            <div
                              className={cn(
                                "rounded-2xl p-4 mb-3 transition-all shadow-md group-hover:scale-110 group-hover:shadow-lg",
                                imageError
                                  ? "bg-destructive/10"
                                  : "bg-primary/10 group-hover:bg-primary/20",
                              )}
                            >
                              {imageError ? (
                                <AlertCircle className="h-8 w-8 text-destructive" />
                              ) : (
                                <Upload
                                  className={cn(
                                    "h-8 w-8 transition-all",
                                    imageError
                                      ? "text-destructive"
                                      : "text-primary group-hover:text-primary/80 group-hover:scale-110",
                                  )}
                                />
                              )}
                            </div>
                            <p
                              className={cn(
                                "text-sm font-semibold mb-2",
                                imageError
                                  ? "text-destructive"
                                  : "text-foreground",
                              )}
                            >
                              {imageError
                                ? "Upload Failed"
                                : "Click or drag & drop"}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              Max 5MB, up to {MAX_IMAGES} photos
                            </p>
                          </div>
                        </div>
                      )}

                      {imageError && (
                        <Alert
                          variant="destructive"
                          className="mt-1.5 text-xs py-1.5"
                        >
                          <AlertCircle className="h-3 w-3" />
                          <AlertDescription className="text-xs">
                            {imageError}
                          </AlertDescription>
                        </Alert>
                      )}
                    </div>

                    {/* Email (auto-filled from session, read-only) */}
                    {user?.email && (
                      <div>
                        <Label
                          htmlFor="customerEmail"
                          className="text-sm font-semibold mb-2 block text-foreground/90"
                        >
                          Your Email
                        </Label>
                        <Input
                          id="customerEmail"
                          type="email"
                          value={customerEmail || user.email}
                          readOnly
                          disabled
                          className="h-10 bg-muted cursor-not-allowed text-sm"
                          placeholder="your@email.com"
                        />
                        <p className="text-xs text-muted-foreground mt-1">
                          From your account
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>

              {/* Submit Error */}
              {submitError && (
                <Alert variant="destructive" className="text-xs py-2">
                  <AlertCircle className="h-3 w-3" />
                  <AlertDescription className="text-xs">
                    {submitError}
                  </AlertDescription>
                </Alert>
              )}

              {/* Submit Button */}
              <div className="pt-4 max-w-[1400px] mx-auto">
                <Button
                  type="submit"
                  disabled={submitting || claimMutation.isPending}
                  className="w-full h-12 text-base font-semibold shadow-xl hover:shadow-2xl transition-all bg-gradient-to-r from-primary to-primary/90 hover:from-primary/90 hover:to-primary"
                  size="lg"
                >
                  {submitting ? (
                    <>
                      <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                      Submitting...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="mr-2 h-5 w-5" />
                      Submit for Approval
                    </>
                  )}
                </Button>
                {!isAuthenticated && (
                  <p className="text-sm text-muted-foreground text-center mt-3">
                    You&apos;ll be asked to sign in or register when you submit
                  </p>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </>
  );
}
