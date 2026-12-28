/**
 * Database types for the Supabase client.
 *
 * Hand-written to match supabase/migrations until the Supabase CLI is linked.
 * Replace with generated types once it is:
 *   npx supabase gen types typescript --linked > src/shared/database.types.ts
 */

export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type OrganizationType = "agency" | "landlord" | "developer";
type ListingType = "sale" | "rent";
type ListingStatus = "draft" | "published" | "archived";
type PropertyCategory = "residential" | "commercial" | "land";
type PropertyType =
  | "apartment"
  | "duplex"
  | "detached_house"
  | "semi_detached_house"
  | "terrace"
  | "bungalow"
  | "penthouse"
  | "land"
  | "office"
  | "shop"
  | "warehouse";
type RentPeriod = "year" | "month" | "day";
type OrgRole = "owner" | "admin" | "agent";
/** districts.kind (check constraint, migration 16). */
export type DistrictKind = "district" | "satellite_town" | "corridor";
type EnquiryStatus = "new" | "responded" | "closed";
type LegalService = "title_verification" | "survey_verification" | "agreement_review" | "transfer_consent" | "due_diligence";
type LegalRequestStatus = "new" | "in_progress" | "completed" | "closed";
/** Icon names allowed by the legal_services.icon check constraint. */
export type LegalServiceIcon =
  | "file-search"
  | "file-text"
  | "gavel"
  | "messages"
  | "key"
  | "land"
  | "scale"
  | "shield"
  | "building"
  | "handshake";
type DistrictRatingCategory =
  | "security"
  | "road_access"
  | "electricity"
  | "infrastructure"
  | "lifestyle"
  | "flood_safety"
  | "traffic_flow";

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          phone: string | null;
          avatar_url: string | null;
          onboarded_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
        };
        Update: {
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
        };
        Relationships: [];
      };
      organizations: {
        Row: {
          id: string;
          name: string;
          slug: string;
          type: OrganizationType;
          about: string | null;
          phone: string | null;
          email: string | null;
          website: string | null;
          logo_url: string | null;
          is_premium_partner: boolean;
          created_by: string | null;
          created_at: string;
          updated_at: string;
          /** Migration 15; set only by its functions. */
          verification_status: "not_started" | "submitted" | "approved" | "rejected";
          verified_until: string | null;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          type: OrganizationType;
          about?: string | null;
          phone?: string | null;
          email?: string | null;
          website?: string | null;
          logo_url?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["organizations"]["Insert"]>;
        Relationships: [];
      };
      organization_members: {
        Row: { organization_id: string; user_id: string; role: OrgRole; created_at: string };
        Insert: { organization_id: string; user_id: string; role?: OrgRole };
        Update: { role?: OrgRole };
        Relationships: [
          {
            foreignKeyName: "organization_members_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
        ];
      };
      platform_admins: {
        Row: { user_id: string; note: string | null; created_at: string };
        Insert: { user_id: string; note?: string | null };
        Update: { note?: string | null };
        Relationships: [];
      };
      districts: {
        Row: {
          id: number;
          name: string;
          slug: string;
          kind: DistrictKind;
          aliases: string[];
          lat: number | null;
          lng: number | null;
        };
        Insert: { name: string; slug: string; kind?: DistrictKind; aliases?: string[]; lat?: number | null; lng?: number | null };
        Update: { name?: string; slug?: string; kind?: DistrictKind; aliases?: string[]; lat?: number | null; lng?: number | null };
        Relationships: [];
      };
      properties: {
        Row: {
          id: string;
          organization_id: string;
          district_id: number;
          slug: string;
          title: string;
          description: string | null;
          listing_type: ListingType;
          category: PropertyCategory;
          property_type: PropertyType;
          status: ListingStatus;
          price: number;
          rent_period: RentPeriod | null;
          address: string | null;
          bedrooms: number | null;
          bathrooms: number | null;
          area_sqm: number | null;
          land_size_sqm: number | null;
          title_document: string | null;
          completion_percent: number | null;
          development_note: string | null;
          is_furnished: boolean;
          is_featured: boolean;
          deal_label: string | null;
          /** Migration 29: the public, approximate point (150-350 m from the exact pin). Written only by the database. */
          map_lat: number | null;
          map_lng: number | null;
          features: string[];
          published_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          organization_id: string;
          district_id: number;
          slug: string;
          title: string;
          description?: string | null;
          listing_type: ListingType;
          category: PropertyCategory;
          property_type: PropertyType;
          status?: ListingStatus;
          price: number;
          rent_period?: RentPeriod | null;
          address?: string | null;
          bedrooms?: number | null;
          bathrooms?: number | null;
          area_sqm?: number | null;
          land_size_sqm?: number | null;
          title_document?: string | null;
          completion_percent?: number | null;
          development_note?: string | null;
          is_furnished?: boolean;
          is_featured?: boolean;
          deal_label?: string | null;
          features?: string[];
          published_at?: string | null;
        };
        Update: Partial<Database["public"]["Tables"]["properties"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "properties_organization_id_fkey";
            columns: ["organization_id"];
            isOneToOne: false;
            referencedRelation: "organizations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "properties_district_id_fkey";
            columns: ["district_id"];
            isOneToOne: false;
            referencedRelation: "districts";
            referencedColumns: ["id"];
          },
        ];
      };
      property_images: {
        Row: {
          id: string;
          property_id: string;
          url: string;
          storage_path: string | null;
          alt: string | null;
          position: number;
          created_at: string;
          // Migration 20 (media). Rows are added by finish_media_upload(); members may update position and alt only.
          organization_id: string | null;
          uploaded_by: string | null;
          bucket: string;
          card_url: string | null;
          card_path: string | null;
          original_name: string | null;
          mime_type: string | null;
          size_bytes: number | null;
          width: number | null;
          height: number | null;
          sha256: string | null;
          status: "uploading" | "ready" | "rejected" | "archived";
          visibility: "public" | "private";
        };
        Insert: {
          id?: string;
          property_id: string;
          url: string;
          storage_path?: string | null;
          alt?: string | null;
          position?: number;
        };
        Update: Partial<Database["public"]["Tables"]["property_images"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "property_images_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      enquiries: {
        Row: {
          id: string;
          property_id: string;
          organization_id: string;
          sender_user_id: string | null;
          name: string;
          email: string;
          phone: string | null;
          message: string;
          status: EnquiryStatus;
          created_at: string;
          updated_at: string;
        };
        /** organization_id and sender_user_id are filled by a database trigger. */
        Insert: {
          property_id: string;
          name: string;
          email: string;
          phone?: string | null;
          message: string;
        };
        /** Only `status` is updatable (column privilege), and only by the organization. */
        Update: { status?: EnquiryStatus };
        Relationships: [
          {
            foreignKeyName: "enquiries_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      organization_invitations: {
        Row: {
          id: string;
          organization_id: string;
          email: string;
          role: OrgRole;
          token: string;
          invited_by: string | null;
          created_at: string;
          expires_at: string;
          accepted_at: string | null;
          accepted_by: string | null;
        };
        /** Only these columns are insertable; the token is generated by the database. */
        Insert: { organization_id: string; email: string; role?: OrgRole };
        Update: Record<string, never>;
        Relationships: [];
      };
      legal_requests: {
        Row: {
          id: string;
          service: LegalService | null;
          service_id: string | null;
          property_id: string | null;
          property_details: string | null;
          name: string;
          email: string;
          phone: string;
          message: string | null;
          status: LegalRequestStatus;
          requester_id: string | null;
          created_at: string;
          updated_at: string;
        };
        /** Only these columns are insertable; requester and status are set by the database. */
        Insert: {
          service?: LegalService | null;
          service_id?: string | null;
          property_id?: string | null;
          property_details?: string | null;
          name: string;
          email: string;
          phone: string;
          message?: string | null;
        };
        /** Platform admins only (RLS + column grant). */
        Update: { status?: LegalRequestStatus };
        Relationships: [
          {
            foreignKeyName: "legal_requests_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "legal_services";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "legal_requests_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
      district_ratings: {
        Row: {
          district_id: number;
          category: DistrictRatingCategory;
          score: number;
          note: string | null;
          updated_by: string | null;
          updated_at: string;
        };
        Insert: { district_id: number; category: DistrictRatingCategory; score: number; note?: string | null };
        Update: { score?: number; note?: string | null };
        Relationships: [
          {
            foreignKeyName: "district_ratings_district_id_fkey";
            columns: ["district_id"];
            isOneToOne: false;
            referencedRelation: "districts";
            referencedColumns: ["id"];
          },
        ];
      };
      legal_services: {
        Row: {
          id: string;
          slug: string;
          title: string;
          icon: LegalServiceIcon;
          summary: string;
          description: string;
          covers: string[];
          reasons: string[];
          image_url: string | null;
          kind: "legal" | "property";
          position: number;
          is_published: boolean;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          slug: string;
          title: string;
          icon?: LegalServiceIcon;
          summary: string;
          description: string;
          covers?: string[];
          reasons?: string[];
          image_url?: string | null;
          position?: number;
          is_published?: boolean;
        };
        Update: Partial<{
          slug: string;
          title: string;
          icon: LegalServiceIcon;
          summary: string;
          description: string;
          covers: string[];
          reasons: string[];
          image_url: string | null;
          position: number;
          is_published: boolean;
        }>;
        Relationships: [];
      };
      saved_properties: {
        Row: { user_id: string; property_id: string; created_at: string };
        Insert: { property_id: string; user_id?: string };
        Update: Partial<Database["public"]["Tables"]["saved_properties"]["Insert"]>;
        Relationships: [
          {
            foreignKeyName: "saved_properties_property_id_fkey";
            columns: ["property_id"];
            isOneToOne: false;
            referencedRelation: "properties";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      district_listing_counts: {
        Row: { id: number; name: string; slug: string; listing_count: number };
        Relationships: [];
      };
      /** Business phone numbers only; null for private landlords. */
      organization_contacts: {
        Row: { id: string; phone: string | null };
        Relationships: [];
      };
    };
    Functions: {
      /** Migration 18; read through untyped() until types are generated. */
      discovery_candidates: {
        Args: {
          p_listing?: ListingType | null;
          p_category?: PropertyCategory | null;
          p_type?: PropertyType | null;
          p_period?: RentPeriod | null;
          p_max_price?: number | null;
          p_min_beds?: number | null;
          p_featured_only?: boolean;
          p_limit?: number;
        };
        Returns: {
          id: string;
          organization_id: string;
          district: string;
          listing_type: ListingType;
          category: PropertyCategory;
          property_type: PropertyType;
          price: number;
          bedrooms: number | null;
          published_at: string | null;
          is_featured: boolean;
          photo_count: number;
          description_length: number;
          has_address: boolean;
          has_area: boolean;
          feature_count: number;
          trust: "verified" | "legacy" | "unverified";
          views_30d: number;
          enquiries_30d: number;
          saves_30d: number;
        }[];
      };
      search_suggest: {
        Args: { p_q: string; p_limit?: number };
        Returns: {
          slug: string;
          title: string;
          district: string;
          price: number;
          listing_type: ListingType;
          rent_period: RentPeriod | null;
        }[];
      };
      record_property_view: {
        Args: { property_uuid: string; visitor_uuid: string };
        Returns: undefined;
      };
      get_listing_analytics: {
        Args: { org_uuid: string };
        Returns: { property_id: string; view_count: number; enquiry_count: number }[];
      };
      reorder_property_images: {
        Args: { property_uuid: string; image_ids: string[] };
        Returns: undefined;
      };
      bulk_set_listing_status: {
        Args: { property_ids: string[]; next_status: ListingStatus };
        Returns: number;
      };
      complete_onboarding: {
        Args: { account_type: string; organization_name?: string; organization_phone?: string };
        Returns: string | null;
      };
      my_organizations: {
        Args: Record<string, never>;
        Returns: {
          id: string;
          name: string;
          slug: string;
          type: OrganizationType;
          phone: string | null;
          email: string | null;
          role: OrgRole;
        }[];
      };
      is_platform_admin: { Args: Record<string, never>; Returns: boolean };
      invitation_preview: {
        Args: { invite_token: string };
        Returns: { organization_name: string; role: OrgRole; email: string; expired: boolean; accepted: boolean }[];
      };
      accept_invitation: { Args: { invite_token: string }; Returns: string };
      organization_team: {
        Args: { org: string };
        Returns: { user_id: string; full_name: string | null; email: string | null; role: OrgRole; joined_at: string }[];
      };
    };
    Enums: {
      organization_type: OrganizationType;
      listing_type: ListingType;
      listing_status: ListingStatus;
      property_category: PropertyCategory;
      property_type: PropertyType;
      rent_period: RentPeriod;
      org_role: OrgRole;
      enquiry_status: EnquiryStatus;
      legal_service: LegalService;
      legal_request_status: LegalRequestStatus;
      district_rating_category: DistrictRatingCategory;
    };
    CompositeTypes: Record<string, never>;
  };
};

export type Tables<T extends keyof Database["public"]["Tables"]> = Database["public"]["Tables"][T]["Row"];
export type Enums<T extends keyof Database["public"]["Enums"]> = Database["public"]["Enums"][T];
export type Views<T extends keyof Database["public"]["Views"]> = Database["public"]["Views"][T]["Row"];
