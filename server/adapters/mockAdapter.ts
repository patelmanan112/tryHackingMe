import { getProviderPublicInfo } from "../../shared/providerInfo.js";
import type {
  BlockerLevel,
  ChecklistItem,
  Finding,
  ManualVerificationItem,
  RankedQuestion,
  RawLlmExtraction,
  UpcomingQuestion,
} from "../../shared/schema.js";
import { detectDeterministicContradictions } from "../services/contradictionDetector.js";
import { transcribeWithLocalWhisper } from "../services/localWhisper.js";
import { classifyNegationInClause } from "../validation/negation.js";
import {
  ProviderUpstreamError,
  type ExtractOptions,
  type LlmAdapter,
  type TranscribeOptions,
} from "./types.js";

interface ConfirmedRule {
  idKey: string;
  pattern: RegExp;
  category: string;
  checklistTitle: (quote: string) => string;
  explanation: (quote: string) => string;
  specializedGap?: {
    category: string;
    explanation: (quote: string) => string;
    question: (quote: string) => string;
    blockerLevel: BlockerLevel;
    rationale: string;
    alreadySatisfiedBy?: RegExp;
  };
}

interface UnclearRule {
  pattern: RegExp;
  category: string;
  explanation: (quote: string) => string;
  question: (quote: string, subject: string) => string;
  blockerLevel: BlockerLevel;
  rationale: string;
}

const CONFIRMED_RULES: ConfirmedRule[] = [
  {
    idKey: "ecommerce",
    pattern: /\b(e-?commerce\s+(?:website|site|store|platform)|online\s+store|online\s+shop)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested "${q}" as the core deliverable.`,
    specializedGap: {
      category: "Catalog & Order Rules",
      explanation: (q) =>
        `Product catalog size, variants (size/color), tax/shipping rules, and digital vs. physical fulfillment for "${q}" are not specified. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()}, roughly how many SKUs/products will launch initially, and do you need shipping rates, tax calculation, or inventory tracking?`,
      blockerLevel: "high",
      rationale: "Catalog complexity and fulfillment rules drive checkout and database architecture.",
      alreadySatisfiedBy: /\b(\d+\s*(?:products?|SKUs?|items?)|digital\s+downloads?|shipping|inventory)\b/i,
    },
  },
  {
    idKey: "booking",
    pattern: /\b(booking\s+(?:system|portal|flow|app|engine|form)|appointment\s+(?:booking|scheduling|form)|scheduling\s+system|online\s+booking)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Implement ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested a "${q}".`,
    specializedGap: {
      category: "Scheduling & Calendar Rules",
      explanation: (q) =>
        `Time-zone behavior, calendar sync (Google/Outlook), buffer times, and cancellation/confirmation rules for "${q}" are not settled. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()}, should customers pick specific open time slots synced to your calendar with SMS/email confirmation, or submit a callback request?`,
      blockerLevel: "high",
      rationale: "Live slot scheduling vs. simple request submission strongly changes backend and calendar complexity.",
      alreadySatisfiedBy: /\b(google\s+calendar|outlook|time\s*zone|cancellation|buffer|callback\s+(?:only|request))\b/i,
    },
  },
  {
    idKey: "emergency_dispatch",
    pattern: /\b(quick\s+call\s+button(?:\s+for\s+emergencies)?|click-to-call|emergency\s+(?:roadside\s+help|hotline|call|dispatch)|24[-/ ]?7\s+(?:shop|support|service|availability)|round-the-clock\s+availability)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Implement ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly highlighted "${q}" as a core capability.`,
    specializedGap: {
      category: "Emergency Call Routing & Dispatch",
      explanation: (q) =>
        `Phone routing rules, after-hours forwarding, service-radius coverage, and roadside location capture for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()} and emergency call routing, should calls dial one fixed shop hotline or route by after-hours shift—and do stranded riders need to share a GPS or location pin?`,
      blockerLevel: "critical",
      rationale: "Emergency dispatch routing and location capture determine whether a simple tel: link suffices or dispatch logic is required.",
      alreadySatisfiedBy: /\b(tel:\s*link|single\s+hotline|dispatch\s+radius|forwarding\s+number)\b/i,
    },
  },
  {
    idKey: "showcase_catalog",
    pattern: /\b(showcase\s+(?:our\s+)?[a-z0-9\s,&-]{2,40}|spare\s+parts|product\s+catalog|service\s+menu)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Build ${q.toLowerCase()} section`,
    explanation: (q) => `Client explicitly asked to "${q}".`,
    specializedGap: {
      category: "Catalog Structure & Pricing Visibility",
      explanation: (q) =>
        `Whether items in "${q}" require a self-managed CMS, live stock/part lookup, or static pricing tiers is unsettled. To be confirmed.`,
      question: (q) => {
        const lower = q.toLowerCase();
        const phrase = lower.startsWith("showcase") ? lower : `showcase ${lower}`;
        return `To ${phrase}, will you display fixed prices and searchable live inventory, or featured highlights that your team updates via a CMS?`;
      },
      blockerLevel: "high",
      rationale: "Live inventory search vs. curated static or CMS showcase drives data modeling and admin effort.",
      alreadySatisfiedBy: /\b(live\s+inventory|part\s+number\s+search|fixed\s+pricing|no\s+prices)\b/i,
    },
  },
  {
    idKey: "mobile_app",
    pattern: /\b(mobile\s+app|iOS\s+app|Android\s+app|React\s+Native|Flutter\s+app)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "Device Platforms & Store Release",
      explanation: (q) =>
        `Target OS versions (iOS vs. Android), offline support, push notifications, and App Store/Play Store account ownership for "${q}" are unsettled. To be confirmed.`,
      question: (q) =>
        `For the ${q}, are we targeting both iOS and Android at launch, do you need offline mode or push notifications, and do you already own the Apple/Google developer accounts?`,
      blockerLevel: "high",
      rationale: "Platform parity and store submission accounts directly affect timeline and tooling.",
      alreadySatisfiedBy: /\b(iOS\s+and\s+Android|offline|push\s+notification|App\s+Store|Play\s+Store)\b/i,
    },
  },
  {
    idKey: "dashboard",
    pattern: /\b(admin\s+panel|admin\s+dashboard|client\s+portal|analytics\s+dashboard|dashboard|SaaS\s+app|web\s*app(?:lication)?)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "Roles & Data Permissions",
      explanation: (q) =>
        `User roles, permission boundaries, and key metrics/workflows inside the "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `Inside the ${q.toLowerCase()}, which distinct user roles exist (e.g., admin, staff, client), and what top 3 actions or metrics must each role see?`,
      blockerLevel: "high",
      rationale: "Role-based access control and data views determine backend schema and UI complexity.",
      alreadySatisfiedBy: /\b(roles?|RBAC|permissions?|admin\s+only|read-only)\b/i,
    },
  },
  {
    idKey: "landing_page",
    pattern: /\b(landing\s+page)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested a "${q}".`,
    specializedGap: {
      category: "Conversion Goal & Integrations",
      explanation: (q) =>
        `Primary conversion action, CRM/analytics tracking, and section flow for the "${q}" are not specified. To be confirmed.`,
      question: (q) =>
        `What is the single primary conversion goal for the ${q.toLowerCase()} (e.g. demo request, waitlist signup, direct purchase), and which analytics or CRM tools should receive leads?`,
      blockerLevel: "high",
      rationale: "Conversion flow dictates CTA hierarchy, form fields, and tracking setup.",
      alreadySatisfiedBy: /\b(HubSpot|Mailchimp|ConvertKit|GA4|analytics|waitlist|demo)\b/i,
    },
  },
  {
    idKey: "website",
    pattern: /\b(website|web\s+site|portfolio\s+site|company\s+site)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested a "${q}".`,
  },
  {
    idKey: "redesign",
    pattern: /\b(redesign|rebrand|revamp|migration)\b/i,
    category: "Scope",
    checklistTitle: (q) => `Execute ${q.toLowerCase()} scope`,
    explanation: (q) => `Client explicitly specified a "${q}" engagement.`,
    specializedGap: {
      category: "Existing Assets & SEO Preservation",
      explanation: (q) =>
        `Whether existing URLs, SEO redirects, CMS content, or brand guidelines must carry over during the "${q}" is not stated. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()}, is there an existing live site whose URLs/SEO rankings need 301 redirects, and are updated brand guidelines (colors, fonts, logo) ready?`,
      blockerLevel: "high",
      rationale: "Missed redirects or unfinalized branding can stall launch or drop search traffic.",
      alreadySatisfiedBy: /\b(301|redirects?|brand\s+guidelines|figma|existing\s+URL)\b/i,
    },
  },
  {
    idKey: "gallery",
    pattern: /\b(photo\s+gallery|image\s+gallery|portfolio\s+gallery|gallery)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Implement ${q.toLowerCase()} feature`,
    explanation: (q) => `Client explicitly requested a "${q}" feature.`,
    specializedGap: {
      category: "Gallery Behavior & Media Specs",
      explanation: (q) =>
        `Item volume, filtering/categories, lightbox or video playback, and upload workflow for the "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()}, roughly how many images/videos will it hold, should visitors filter by category or open a lightbox view, and will you update items yourself via a CMS?`,
      blockerLevel: "medium",
      rationale: "Media volume and self-editing determine whether a static grid or CMS/CDN pipeline is needed.",
      alreadySatisfiedBy: /\b(lightbox|categories|filter|masonry|\d+\s*(?:photos|images)|CMS)\b/i,
    },
  },
  {
    idKey: "payments",
    pattern: /\b(Stripe|PayPal|Razorpay|checkout|payment\s+(?:gateway|integration|processing)|subscriptions?)\b/i,
    category: "Integration",
    checklistTitle: (q) => `Integrate ${q}`,
    explanation: (q) => `Client explicitly referenced "${q}" for payments.`,
    specializedGap: {
      category: "Payment Flows & Compliance",
      explanation: (q) =>
        `Supported currencies, one-time vs. recurring billing, invoice/receipt emails, and webhook failure handling for "${q}" are unsettled. To be confirmed.`,
      question: (q) =>
        `For ${q}, are you charging one-time payments, recurring subscriptions, or both—and which currencies, tax rules, and refund policies must be supported?`,
      blockerLevel: "critical",
      rationale: "Billing model and tax/currency rules directly shape checkout logic and legal compliance.",
      alreadySatisfiedBy: /\b(one-time|recurring|subscription|USD|EUR|INR|GBP|VAT|GST)\b/i,
    },
  },
  {
    idKey: "forms",
    pattern: /\b(contact\s+form|lead\s+form|intake\s+form|application\s+form)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Implement ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested a "${q}".`,
    specializedGap: {
      category: "Form Routing & Spam Control",
      explanation: (q) =>
        `Required form fields, file attachments, spam protection, and notification/CRM destination for "${q}" are not specified. To be confirmed.`,
      question: (q) =>
        `Where should submissions from the ${q.toLowerCase()} be delivered (email inbox, Slack, or CRM), and do you need file uploads or conditional fields?`,
      blockerLevel: "low",
      rationale: "Form routing and file uploads affect backend/email service selection.",
      alreadySatisfiedBy: /\b(HubSpot|Salesforce|Zapier|file\s+upload|email\s+to)\b/i,
    },
  },
  {
    idKey: "auth",
    pattern: /\b(login|authentication|sign-?up|SSO|OAuth|user\s+accounts?)\b/i,
    category: "Security & Auth",
    checklistTitle: (q) => `Implement ${q}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "Authentication Method & Recovery",
      explanation: (q) =>
        `Login methods (email/magic-link vs. Google/Microsoft SSO), MFA requirements, and invitation flows for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For ${q}, should users sign in with email/password, magic links, or Google/Microsoft SSO—and is multi-factor authentication (2FA) required?`,
      blockerLevel: "high",
      rationale: "Auth provider choices affect security posture and onboarding UX.",
      alreadySatisfiedBy: /\b(magic\s+link|Google\s+SSO|SAML|2FA|MFA|email\/password)\b/i,
    },
  },
  {
    idKey: "blog_cms",
    pattern: /\b(blog|CMS|WordPress|Shopify|Webflow|Sanity|Strapi)\b/i,
    category: "Platform / Content",
    checklistTitle: (q) => `Set up ${q}`,
    explanation: (q) => `Client explicitly mentioned "${q}".`,
    specializedGap: {
      category: "Editorial & Content Migration",
      explanation: (q) =>
        `Author permissions, existing article migration, and custom content types for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For ${q}, are we migrating existing posts from another platform, and how many non-technical editors need publishing access?`,
      blockerLevel: "medium",
      rationale: "Content migration and editor workflows govern CMS schema design.",
      alreadySatisfiedBy: /\b(migrate|existing\s+posts|authors?|editors?)\b/i,
    },
  },
  {
    idKey: "ai_feature",
    pattern: /\b(AI\s+(?:chatbot|assistant|agent|search|feature)|LLM|OpenAI|Gemini|Claude|RAG)\b/i,
    category: "AI Feature",
    checklistTitle: (q) => `Build ${q}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "AI Grounding, Guardrails & API Cost",
      explanation: (q) =>
        `Knowledge sources, hallucination guardrails, latency expectations, and monthly token/API budget for "${q}" are not specified. To be confirmed.`,
      question: (q) =>
        `For ${q}, which exact documents or data sources should it answer from, what should happen when it is unsure, and who will own the ongoing LLM API billing?`,
      blockerLevel: "critical",
      rationale: "Grounding data, fallback behavior, and API billing caps are critical before AI implementation.",
      alreadySatisfiedBy: /\b(PDF|knowledge\s+base|token\s+budget|fallback)\b/i,
    },
  },
  {
    idKey: "api_integration",
    pattern: /\b(API\s+integration|REST\s+API|GraphQL|webhook|CRM\s+sync|ERP\s+sync|Zapier|real-time\s+inventory\s+sync|inventory\s+sync|two-way\s+sync)\b/i,
    category: "Integration",
    checklistTitle: (q) => `Implement ${q}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "API Credentials & Sync Direction",
      explanation: (q) =>
        `API documentation, sandbox credentials, one-way vs. two-way sync, and retry/error handling for "${q}" are unsettled. To be confirmed.`,
      question: (q) =>
        `For ${q}, do you have sandbox API credentials and documentation ready, and should data sync one-way or two-way with conflict handling?`,
      blockerLevel: "critical",
      rationale: "Third-party API quirks and missing sandbox access routinely block integration work.",
      alreadySatisfiedBy: /\b(sandbox|one-way|two-way|API\s+docs|swagger)\b/i,
    },
  },
  {
    idKey: "healthcare",
    pattern: /\b(clinic|telehealth|patient\s+portal|medical|healthcare|HIPAA)\b/i,
    category: "Domain & Compliance",
    checklistTitle: (q) => `Support ${q.toLowerCase()} requirements`,
    explanation: (q) => `Client specified a healthcare/clinical context: "${q}".`,
    specializedGap: {
      category: "Healthcare Privacy & Compliance",
      explanation: (q) =>
        `Regulatory requirements (HIPAA/GDPR/PHI encryption, BAA-signed hosting, and consent records) for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `Because this involves "${q}", must patient data meet HIPAA or local healthcare compliance (BAA-eligible hosting, audit logs, encrypted intake)?`,
      blockerLevel: "critical",
      rationale: "Compliance mandates dictate hosting providers, data storage, and third-party APIs.",
      alreadySatisfiedBy: /\b(no\s+PHI|HIPAA\s+compliant|BAA\s+ready)\b/i,
    },
  },
  {
    idKey: "realestate",
    pattern: /\b(real\s+estate|property\s+listings?|MLS|IDX|map\s+search)\b/i,
    category: "Domain Feature",
    checklistTitle: (q) => `Build ${q.toLowerCase()} workflow`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "Listing Feed & Map Provider",
      explanation: (q) =>
        `Listing source (manual entry vs. MLS/IDX feed), map provider (Google Maps vs. Mapbox), and search filters for "${q}" are unsettled. To be confirmed.`,
      question: (q) =>
        `For ${q.toLowerCase()}, are listings pulled from an MLS/IDX feed or entered manually, and which search filters (price, beds, radius) are required?`,
      blockerLevel: "high",
      rationale: "MLS/IDX integrations and map APIs carry distinct licensing and backend costs.",
      alreadySatisfiedBy: /\b(Mapbox|Google\s+Maps|manual\s+entry)\b/i,
    },
  },
  {
    idKey: "membership",
    pattern: /\b(course\s+platform|LMS|membership\s+site|community\s+portal|paywall)\b/i,
    category: "Deliverable",
    checklistTitle: (q) => `Build ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested a "${q}".`,
    specializedGap: {
      category: "Access Tiers & Video Hosting",
      explanation: (q) =>
        `Membership tiers, drip-content rules, and video hosting provider for "${q}" are not specified. To be confirmed.`,
      question: (q) =>
        `For the ${q.toLowerCase()}, how many membership tiers are needed, will content drip over time, and where will course videos be hosted (Vimeo, Mux, YouTube)?`,
      blockerLevel: "high",
      rationale: "Video hosting and subscription gating determine platform choice and cost.",
      alreadySatisfiedBy: /\b(Vimeo|Mux|Wistia|drip)\b/i,
    },
  },
  {
    idKey: "analytics_export",
    pattern: /\b(analytics|reporting|CSV\s+export|PDF\s+export|charts|KPI\s+tracking)\b/i,
    category: "Feature",
    checklistTitle: (q) => `Implement ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "Metrics Definitions & Export Formats",
      explanation: (q) =>
        `Exact KPI formulas, date-range filters, and export formats for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For ${q.toLowerCase()}, which exact metrics or formulas must be calculated, and do users need scheduled reports or CSV/PDF downloads?`,
      blockerLevel: "medium",
      rationale: "Undefined reporting formulas often hide complex data aggregation requirements.",
      alreadySatisfiedBy: /\b(CSV\s+and\s+PDF|daily\s+rollup)\b/i,
    },
  },
  {
    idKey: "rbac_auth",
    pattern: /\b(role-based\s+permissions|user\s+accounts|RBAC|SSO|multi-tenant)\b/i,
    category: "Security & Access",
    checklistTitle: (q) => `Implement ${q.toLowerCase()}`,
    explanation: (q) => `Client explicitly requested "${q}".`,
    specializedGap: {
      category: "User Roles & Access Matrix",
      explanation: (q) =>
        `Exact user roles, permission boundaries, and tenant isolation rules for "${q}" are not defined. To be confirmed.`,
      question: (q) =>
        `For ${q.toLowerCase()}, which distinct user roles exist (e.g., admin, partner, viewer) and what data can each role edit or see?`,
      blockerLevel: "high",
      rationale: "Access-control boundaries affect database schema, API auth guards, and QA scope.",
      alreadySatisfiedBy: /\b(admin\s+and\s+viewer|read-only\s+role|permission\s+matrix)\b/i,
    },
  },
  {
    idKey: "budget_explicit",
    pattern:
      /((?:under\s+|around\s+|up\s+to\s+|max(?:imum)?\s+)?(?:\$|₹)\s?\d+(?:,\d+)*(?:\.\d{1,2})?(?:\s*[kKmM](?!\w)|\s+(?:lakh|lakhs|crore|crores)\b)?|(?:under\s+|around\s+|up\s+to\s+|max(?:imum)?\s+)?\b(?:Rs\.?|INR|USD|EUR|GBP)\s*\d+(?:,\d+)*(?:\.\d{1,2})?(?:\s*[kKmM](?!\w)|\s+(?:lakh|lakhs|crore|crores)\b)?|(?:under\s+|around\s+|up\s+to\s+|max(?:imum)?\s+)?\b\d+(?:,\d+)*(?:\.\d{1,2})?(?:\s*[kKmM](?=\s|[,.;!?]|$))?\s*(?:USD|EUR|GBP|INR|dollars?|euros?|pounds?|rupees?|lakh|lakhs|crore|crores)\b)/i,
    category: "Budget",
    checklistTitle: (q) => `Align scope to stated budget (${q})`,
    explanation: (q) => `Client stated a specific budget figure: "${q}".`,
  },
  {
    idKey: "content_ownership",
    pattern:
      /\b(?:(?:I|we|our\s+team|my\s+team|the\s+client|client)\s+(?:will|'ll|can|already)?\s*(?:provide|supply|send|share|write|prepare|handle|upload|give|deliver)\s+(?:all\s+|the\s+|our\s+|final\s+){0,2}(?:written\s+|product\s+|brand\s+)?(?:copy|copywriting|content|images|photos|photography|assets|text|media|logos?|branding|descriptions?|copy\s+and\s+photos)|(?:I|we)\s+(?:already\s+)?have\s+(?:the\s+|our\s+)?(?:copy|content|images|photos|assets|logos?|branding|brand\s+assets)|content\s+owned\s+by\s+[A-Za-z0-9 ]{2,30})\b/i,
    category: "Content Ownership",
    checklistTitle: (q) => `Include content (${q})`,
    explanation: (q) => `Client explicitly confirmed content responsibility: "${q}".`,
  },
  {
    idKey: "quantity_constraint",
    pattern:
      /\b\d+(?:\+|(?:\s*-\s*\d+))?\s+(?:pages?|products?|SKUs?|users?|seats?|screens?|views?|locations?|items?|listings?|members?)\b/i,
    category: "Scope Constraint",
    checklistTitle: (q) => `Support ${q.toLowerCase()} scope`,
    explanation: (q) => `Client stated a concrete quantity constraint: "${q}".`,
  },
  {
    idKey: "date_explicit",
    pattern: /\b((?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2}(?:st|nd|rd|th)?(?:,\s*\d{4})?|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4})\b/i,
    category: "Timeline",
    checklistTitle: (q) => `Target milestone date (${q})`,
    explanation: (q) => `Client provided an explicit date reference: "${q}".`,
  },
  {
    idKey: "timeline_window",
    pattern: /\b((?:within|in|over)\s+(?:the\s+next\s+)?(?:\d+|one|two|three|four|five|six|eight|ten|twelve)\s+(?:days?|weeks?|months?)|(?:before|by)\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)|by\s+next\s+(?:week|month|quarter)|next\s+(?:month|quarter|\d+\s+(?:days?|weeks?|months?))|Q[1-4](?:\s+\d{4})?)\b/i,
    category: "Timeline",
    checklistTitle: (q) => `Deliver within stated timeframe (${q})`,
    explanation: (q) => `Client stated a target delivery timeframe: "${q}".`,
  },
];

const UNCLEAR_RULES: UnclearRule[] = [
  {
    pattern: /\b(ASAP|as soon as possible|urgently|right away|immediately|yesterday)\b/i,
    category: "Timeline",
    explanation: (q) =>
      `"${q}" expresses urgency, but no concrete delivery date, milestone schedule, or launch window is given.`,
    question: (q, subject) =>
      `What is the exact delivery date or launch deadline meant by "${q}" for the ${subject}, and is there an external event driving it?`,
    blockerLevel: "critical",
    rationale: "Schedule urgency affects staffing, prioritization, and feasibility.",
  },
  {
    pattern: /\b(quickly|fast|soon|in a few days|shortly)\b/i,
    category: "Timeline",
    explanation: (q) =>
      `"${q}" is a relative timeframe that different stakeholders interpret differently.`,
    question: (q, subject) =>
      `What exact calendar date or week count corresponds to "${q}" for shipping the ${subject}?`,
    blockerLevel: "critical",
    rationale: "Relative timeframes prevent reliable milestone planning.",
  },
  {
    pattern:
      /\b(modern|clean(?!\s+(?:energy|water|air|fuel|power|tech|technology|data|room|rooms|slate|record|records|label|food|living|health|beauty)\b)|nice|sleek|professional|minimalist|cool|beautiful|stunning|fresh)\b/i,
    category: "Design Direction",
    explanation: (q) =>
      `"${q}" is subjective; visual style, brand references, and layout expectations are not defined.`,
    question: (q, subject) =>
      `Can you share 2–3 live examples or brand references that capture what "${q}" looks like for your ${subject}?`,
    blockerLevel: "medium",
    rationale: "Subjective design terms cause avoidable UI/visual rework.",
  },
  {
    pattern: /\b(simple|basic|small|lightweight|standard|MVP)\b/i,
    category: "Scope Boundaries",
    explanation: (q) =>
      `"${q}" leaves functional boundaries open to interpretation (edge cases, admin controls, integrations).`,
    question: (q, subject) =>
      `Which capabilities are strictly must-have in "${q}" for the ${subject} v1, and which can wait for phase 2?`,
    blockerLevel: "high",
    rationale: "Ambiguous scope boundaries risk misaligned effort estimates.",
  },
  {
    pattern: /\b(affordable|cheap|reasonable|flexible\s+budget|budget-friendly)\b/i,
    category: "Budget",
    explanation: (q) =>
      `"${q}" mentions cost sensitivity without specifying a numeric budget ceiling.`,
    question: (q, subject) =>
      `What numeric budget range fits "${q}" for this ${subject} so we can recommend the right technical scope?`,
    blockerLevel: "high",
    rationale: "Budget bounds determine custom build vs. off-the-shelf tooling tradeoffs.",
  },
  {
    pattern: /\b(maybe|or something|etc\.?|and more|whatever works|not sure|later)\b/i,
    category: "Optional / Deferred Scope",
    explanation: (q) =>
      `"${q}" signals tentative or deferred expectations that should not be silently included or excluded.`,
    question: (q, subject) =>
      `Around "${q}" on the ${subject}, should that item be quoted as a separate phase-2 option or excluded from v1?`,
    blockerLevel: "medium",
    rationale: "Tentative wording cannot be committed into a fixed deliverable.",
  },
];

function extractExactMatches(
  input: string,
  regex: RegExp,
  options?: { skipNegated?: boolean; onlyAmbiguousNegated?: boolean }
): string[] {
  const globalFlags = regex.flags.includes("g") ? regex.flags : `${regex.flags}g`;
  const globalRegex = new RegExp(regex.source, globalFlags);
  const matches: string[] = [];
  for (const m of input.matchAll(globalRegex)) {
    const quote = m[0];
    const idx = m.index ?? -1;
    if (!quote || !input.includes(quote)) continue;
    const negKind =
      idx >= 0 ? classifyNegationInClause(input, idx, quote.length) : "none";
    if (options?.skipNegated && negKind !== "none") {
      continue;
    }
    if (options?.onlyAmbiguousNegated && negKind !== "ambiguous") {
      continue;
    }
    if (!matches.includes(quote)) {
      matches.push(quote);
    }
  }
  return matches;
}

const EDGE_STOPWORDS = new Set([
  "a",
  "an",
  "and",
  "are",
  "at",
  "be",
  "between",
  "by",
  "do",
  "either",
  "for",
  "from",
  "have",
  "in",
  "is",
  "it",
  "my",
  "need",
  "of",
  "on",
  "or",
  "our",
  "pay",
  "paying",
  "the",
  "this",
  "that",
  "to",
  "use",
  "using",
  "via",
  "want",
  "we",
  "whether",
  "with",
  "you",
  "your",
]);

function trimLeadingEdgeStopwords(text: string): string {
  const tokens = text.trim().split(/\s+/);
  while (tokens.length > 0 && EDGE_STOPWORDS.has(tokens[0]!.toLowerCase())) {
    tokens.shift();
  }
  return tokens.join(" ");
}

function trimTrailingEdgeStopwords(text: string): string {
  const tokens = text.trim().split(/\s+/);
  while (tokens.length > 0 && EDGE_STOPWORDS.has(tokens[tokens.length - 1]!.toLowerCase())) {
    tokens.pop();
  }
  return tokens.join(" ");
}

function detectChoiceConflicts(input: string): string[] {
  // Detect explicit "A or B" tech/scope alternatives like "WordPress or React", "iOS or both"
  const regex = /\b([A-Za-z0-9.+-]{2,20}(?:\s+[A-Za-z0-9.+-]{2,15})?)(\s+or\s+)([A-Za-z0-9.+-]{2,20}(?:\s+[A-Za-z0-9.+-]{2,15})?)\b/gi;
  const ignored = new Set([
    "yes or no",
    "more or less",
    "day or two",
    "one or two",
    "sooner or later",
    "cash or card",
    "card or cash",
    "credit or debit",
    "debit or credit",
    "email or phone",
    "phone or email",
    "call or text",
    "text or call",
    "pickup or delivery",
    "delivery or pickup",
    "day or night",
  ]);
  const found: string[] = [];
  for (const m of input.matchAll(regex)) {
    const left = trimLeadingEdgeStopwords(m[1] ?? "");
    const connector = m[2] ?? " or ";
    const right = trimTrailingEdgeStopwords(m[3] ?? "");
    if (!left || !right) continue;
    const candidate = `${left}${connector}${right}`;
    if (ignored.has(candidate.toLowerCase())) continue;
    if (input.includes(candidate) && !found.includes(candidate)) {
      found.push(candidate);
    }
  }
  return found.slice(0, 2);
}

export class MockLlmAdapter implements LlmAdapter {
  readonly info = getProviderPublicInfo("mock");

  async transcribeAudio(
    audioBuffer: Buffer,
    mimeType: string,
    options?: TranscribeOptions
  ): Promise<string> {
    if (audioBuffer.byteLength === 0) {
      throw new Error("Audio file is empty.");
    }

    const fallback = options?.fallbackTranscript?.trim();
    const isTestEnv =
      process.env.VITEST === "true" || process.env.NODE_ENV === "test";

    // Keep fast deterministic offline fixtures for unit tests / tiny synthetic buffers
    if (isTestEnv || audioBuffer.byteLength < 256) {
      if (fallback) {
        return fallback;
      }
      const nameHint = options?.fileName?.toLowerCase() ?? "";
      if (nameHint.includes("booking") || nameHint.includes("clinic")) {
        return "Client: Hi, we need a clinic appointment booking system with Stripe checkout ASAP. It should look modern and stay affordable, and we also want patient reminders later.";
      }
      return "Client: Hi team, we need to build a website with a gallery ASAP. We want a modern look and maybe a contact form later, let us know what you need from us.";
    }

    if (process.env.DISABLE_LOCAL_WHISPER === "true") {
      if (fallback) {
        return fallback;
      }
      throw new ProviderUpstreamError(
        "Local Whisper is disabled on this low-memory server (DISABLE_LOCAL_WHISPER=true). Switch engine to Gemini or Local -> Gemini, or add backup call notes.",
        503
      );
    }

    try {
      const whisperText = await transcribeWithLocalWhisper(
        audioBuffer,
        mimeType,
        options?.fileName
      );
      if (whisperText) {
        return whisperText;
      }
      if (fallback) {
        return fallback;
      }
      throw new ProviderUpstreamError(
        "Local Whisper could not detect clear speech in the audio. Try speaking closer to the mic or uploading a clearer recording.",
        422
      );
    } catch (error) {
      if (error instanceof ProviderUpstreamError) {
        throw error;
      }
      if (fallback) {
        return fallback;
      }
      const detail =
        error instanceof Error && error.message
          ? error.message.slice(0, 140)
          : "unexpected decoder or model cache failure";
      console.error(`[whisper] local_transcription_failed: ${detail}`);
      throw new ProviderUpstreamError(
        `Local Whisper could not transcribe this audio recording (${detail}). Try switching to Gemini -> Local or adding backup call notes.`,
        502
      );
    }
  }

  async extractFindings(
    requestText: string,
    _options?: ExtractOptions
  ): Promise<string> {
    const findings: Finding[] = [];
    const checklist: ChecklistItem[] = [];
    const questions: RankedQuestion[] = [];
    let findingCounter = 1;
    let checklistCounter = 1;
    let questionCounter = 1;

    const nextFindingId = () => `f${findingCounter++}`;
    const nextChecklistId = () => `c${checklistCounter++}`;
    const nextQuestionId = () => `q${questionCounter++}`;

    const matchedCategories = new Set<string>();
    const matchedRuleKeys = new Set<string>();
    const coveredQuotes = new Set<string>();
    const confirmedRuleMatches: Array<{ rule: ConfirmedRule; primaryQuote: string }> = [];

    for (const rule of CONFIRMED_RULES) {
      const matches = extractExactMatches(requestText, rule.pattern, {
        skipNegated: true,
      });
      if (matches.length === 0) continue;

      const freshMatches = matches.filter((m) => {
        for (const existing of coveredQuotes) {
          if (existing.toLowerCase().includes(m.toLowerCase())) {
            return false;
          }
        }
        return true;
      });
      if (freshMatches.length === 0) continue;

      const primaryQuote = freshMatches[0]!;
      for (const q of freshMatches) {
        coveredQuotes.add(q);
      }

      const id = nextFindingId();
      matchedCategories.add(rule.category);
      matchedRuleKeys.add(rule.idKey);
      confirmedRuleMatches.push({ rule, primaryQuote });

      findings.push({
        id,
        category: rule.category,
        status: "CONFIRMED",
        quotes: freshMatches,
        explanation: rule.explanation(primaryQuote),
        origin: "extracted",
      });

      checklist.push({
        id: nextChecklistId(),
        title: rule.checklistTitle(primaryQuote),
        findingIds: [id],
        origin: "extracted",
        completed: false,
      });
    }

    // Surface ambiguously negated scope items as UNCLEAR with a clarifying question (never confirmed or silently dropped)
    for (const rule of CONFIRMED_RULES) {
      if (matchedRuleKeys.has(rule.idKey)) continue;
      const ambiguousMatches = extractExactMatches(requestText, rule.pattern, {
        onlyAmbiguousNegated: true,
      });
      if (ambiguousMatches.length === 0) continue;

      const freshAmbiguous = ambiguousMatches.filter((m) => {
        for (const existing of coveredQuotes) {
          if (existing.toLowerCase().includes(m.toLowerCase())) {
            return false;
          }
        }
        return true;
      });
      if (freshAmbiguous.length === 0) continue;

      const primaryQuote = freshAmbiguous[0]!;
      for (const q of freshAmbiguous) {
        coveredQuotes.add(q);
      }

      const id = nextFindingId();
      const qText = `You mentioned "${primaryQuote}" with hesitant or conditional negation — should "${primaryQuote}" be excluded from v1 scope, or included?`;
      findings.push({
        id,
        category: rule.category,
        status: "UNCLEAR",
        quotes: freshAmbiguous,
        explanation: `"${primaryQuote}" appears under uncertain or conditional negation and needs explicit client confirmation before quoting.`,
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "high",
        rationale:
          "Tentative exclusions often become unexpected scope changes unless settled up front.",
        findingId: id,
        origin: "extracted",
      });
    }

    const projectSubject =
      confirmedRuleMatches[0]?.primaryQuote.toLowerCase() ?? "project";

    // Detect unclear wording anchored to the subject
    for (const rule of UNCLEAR_RULES) {
      const matches = extractExactMatches(requestText, rule.pattern);
      if (matches.length === 0) continue;

      const primaryQuote = matches[0]!;
      const id = nextFindingId();
      matchedCategories.add(rule.category);

      const qText = rule.question(primaryQuote, projectSubject);
      findings.push({
        id,
        category: rule.category,
        status: "UNCLEAR",
        quotes: matches,
        explanation: rule.explanation(primaryQuote),
        question: qText,
        origin: "extracted",
      });

      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: rule.blockerLevel,
        rationale: rule.rationale,
        findingId: id,
        origin: "extracted",
      });
    }

    // Detect "X or Y" unresolved decisions in the text
    const conflicts = detectChoiceConflicts(requestText);
    for (const phrase of conflicts) {
      const id = nextFindingId();
      const qText = `You mentioned "${phrase}" — which option should we commit to for v1, or do you want a comparison of cost and timeline for both?`;
      findings.push({
        id,
        category: "Unresolved Choice",
        status: "UNCLEAR",
        quotes: [phrase],
        explanation: `"${phrase}" presents an open alternative rather than a settled decision.`,
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "high",
        rationale: "Open technical or scope alternatives change architecture and estimate.",
        findingId: id,
        origin: "extracted",
      });
    }

    // Add specialized MISSING findings & questions derived from the detected features
    for (const { rule, primaryQuote } of confirmedRuleMatches) {
      const gap = rule.specializedGap;
      if (!gap) continue;
      if (gap.alreadySatisfiedBy?.test(requestText)) continue;

      const id = nextFindingId();
      const qText = gap.question(primaryQuote);
      findings.push({
        id,
        category: gap.category,
        status: "MISSING",
        quotes: [],
        explanation: gap.explanation(primaryQuote),
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: gap.blockerLevel,
        rationale: gap.rationale,
        findingId: id,
        origin: "extracted",
      });
    }

    // Check core structural gaps only when genuinely missing for the project type
    const isWebProject =
      matchedRuleKeys.has("website") ||
      matchedRuleKeys.has("ecommerce") ||
      matchedRuleKeys.has("redesign") ||
      matchedRuleKeys.has("gallery");

    const hasPageList =
      /\b(home\s*page|about\s+page|contact\s+page|pages?:|screens?:|sections?:|\d+\s+pages?|Home,\s*[A-Z])/i.test(
        requestText
      );
    if (isWebProject && !hasPageList) {
      const id = nextFindingId();
      const qText = matchedRuleKeys.has("gallery")
        ? `Which pages should the ${projectSubject} include alongside the gallery (e.g., Home, About, Contact, Pricing)?`
        : `Which specific pages or navigation sections must be designed and built for this ${projectSubject}?`;
      findings.push({
        id,
        category: "Pages / Structure",
        status: "MISSING",
        quotes: [],
        explanation:
          "No page list or site navigation structure was specified. To be confirmed.",
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "high",
        rationale: "Page count and structure directly govern design and front-end build hours.",
        findingId: id,
        origin: "extracted",
      });
    }

    const hasContentOwnership =
      matchedRuleKeys.has("content_ownership") ||
      matchedCategories.has("Content Ownership") ||
      /\b(copy|content|images|photos|assets|we will provide|client will provide|stock photos|copywriting)\b/i.test(
        requestText
      );
    if (!hasContentOwnership && (isWebProject || matchedRuleKeys.has("landing_page"))) {
      const id = nextFindingId();
      const qText = matchedRuleKeys.has("gallery")
        ? "Who owns providing the text copy and final gallery photos/media, and when will those assets be ready?"
        : matchedRuleKeys.has("showcase_catalog")
          ? `Who will supply the final product/service photos, descriptions, and branding for the ${projectSubject} showcase, or should photography and copywriting be scoped in?`
          : `Who will supply the final written copy, brand logos, and imagery for the ${projectSubject}, or should copywriting be scoped in?`;
      findings.push({
        id,
        category: "Content Ownership",
        status: "MISSING",
        quotes: [],
        explanation:
          "Content ownership (who supplies copy and visual assets) is not settled. To be confirmed.",
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "medium",
        rationale: "Unassigned content creation is one of the top causes of launch delays.",
        findingId: id,
        origin: "extracted",
      });
    }

    if (!matchedCategories.has("Timeline")) {
      const id = nextFindingId();
      const qText = `What target launch window or key milestone dates are you aiming for on this ${projectSubject}?`;
      findings.push({
        id,
        category: "Timeline",
        status: "MISSING",
        quotes: [],
        explanation: "No delivery deadline or timeline was stated. To be confirmed.",
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "high",
        rationale: "Timeline constraints govern capacity planning and scope phasing.",
        findingId: id,
        origin: "extracted",
      });
    }

    if (!matchedCategories.has("Budget")) {
      const id = nextFindingId();
      const qText = `What target budget range have you allocated for the ${projectSubject} (including any third-party hosting or plugin fees)?`;
      findings.push({
        id,
        category: "Budget",
        status: "MISSING",
        quotes: [],
        explanation: "No budget range or commercial constraint was mentioned. To be confirmed.",
        question: qText,
        origin: "extracted",
      });
      questions.push({
        id: nextQuestionId(),
        rank: questionCounter - 1,
        question: qText,
        blockerLevel: "medium",
        rationale: "Budget bounds help tailor technical architecture and scope phasing.",
        findingId: id,
        origin: "extracted",
      });
    }

    // Fallback if a very unusual input matched zero CONFIRMED/UNCLEAR rules
    if (!findings.some((f) => f.status !== "MISSING")) {
      const snippet = requestText.trim().slice(0, 80);
      const id = nextFindingId();
      const qText = `Regarding "${snippet}", what concrete user-facing deliverable or workflow are you expecting to ship first?`;
      findings.unshift({
        id,
        category: "Core Deliverable",
        status: "UNCLEAR",
        quotes: [snippet],
        explanation:
          "The request does not name concrete deliverables or technical requirements with sufficient precision.",
        question: qText,
        origin: "extracted",
      });
      questions.unshift({
        id: nextQuestionId(),
        rank: 1,
        question: qText,
        blockerLevel: "critical",
        rationale: "Core deliverables must be defined before estimation.",
        findingId: id,
        origin: "extracted",
      });
    }

    // Rank questions strictly by blocker severity and keep highest-impact questions concise
    const weight: Record<BlockerLevel, number> = {
      critical: 4,
      high: 3,
      medium: 2,
      low: 1,
    };
    questions.sort((a, b) => weight[b.blockerLevel] - weight[a.blockerLevel]);
    const normalizedQuestions = questions.slice(0, 4).map((q, idx) => ({
      ...q,
      rank: idx + 1,
    }));

    const confirmedCount = findings.filter((f) => f.status === "CONFIRMED").length;
    const unclearCount = findings.filter((f) => f.status === "UNCLEAR").length;
    const missingCount = findings.filter((f) => f.status === "MISSING").length;

    const firstConfirmed = findings.find((f) => f.status === "CONFIRMED");
    const projectTitle = firstConfirmed
      ? `Draft Brief: ${firstConfirmed.quotes[0]}`
      : "Draft Project Brief (Needs Clarification)";

    const summary = `Extracted ${confirmedCount} confirmed item(s), ${unclearCount} unclear passage(s), and ${missingCount} missing decision(s) for this ${projectSubject}. Review evidence and resolve blockers before confirming scope.`;

    const upcomingQuestions: UpcomingQuestion[] = [
      {
        id: "uq1",
        phase: "After Kickoff",
        question: `Once the ${projectSubject} scope and delivery date are locked, who will own staging sign-off and weekly feedback turnaround?`,
        triggerCondition: "After initial scope and timeline approval",
        origin: "extracted",
      },
      {
        id: "uq2",
        phase: "Pre-Launch",
        question: `Before launching the ${projectSubject}, who controls DNS/domain registrar access, analytics tags, and production SSL setup?`,
        triggerCondition: "Before final QA and production deployment",
        origin: "extracted",
      },
    ];

    const manualVerifications: ManualVerificationItem[] = [
      ...(unclearCount > 0
        ? [
            {
              id: "mv1",
              kind: "verify" as const,
              title: `Manually verify all ${unclearCount} UNCLEAR quote(s) against the raw client wording`,
              rationale: "Ensure no ambiguous phrases are silently assumed in your estimate.",
              relatedFindingId: findings.find((f) => f.status === "UNCLEAR")?.id,
              completed: false,
              origin: "extracted" as const,
            },
          ]
        : []),
      {
        id: unclearCount > 0 ? "mv2" : "mv1",
        kind: "action",
        title: `Confirm third-party hosting, licensing, and integration feasibility for this ${projectSubject}`,
        rationale: "Check platform limits and recurring costs before quoting fixed pricing.",
        relatedFindingId: findings.find((f) => f.status === "CONFIRMED")?.id,
        completed: false,
        origin: "extracted",
      },
    ];

    const contradictions = detectDeterministicContradictions(requestText);

    const payload: RawLlmExtraction = {
      projectTitle,
      summary,
      findings,
      checklist,
      questions: normalizedQuestions,
      upcomingQuestions,
      manualVerifications,
      contradictions,
    };

    return JSON.stringify(payload);
  }
}
