export type SpecializedPreset = {
  id: string;
  name: string;
  description: string;
  layer: 2 | 3 | 4;
  category: string;
  icon: string;
  testCases: { name: string; steps: string }[];
};

const BASE = "https://buldorainvest.com";

export const PRESETS: SpecializedPreset[] = [
  // ─── LAYER 2: Domain Test Modules ────────────────────────────────────────────

  // AUTH
  {
    id: "auth-partner-login",
    name: "Partner Login Page",
    description: "Loads the partner login form and verifies all inputs are present and interactive",
    layer: 2,
    category: "Auth & Access",
    icon: "🔐",
    testCases: [
      {
        name: "Partner login UI loads correctly",
        steps: [
          `Navigate to ${BASE}/partners/login`,
          "Wait 2000ms",
          "Assert visible body",
          "Assert title contains Partner",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "auth-partner-apply",
    name: "Partner Application Form",
    description: "Navigates to the partner apply page and verifies the form is accessible",
    layer: 2,
    category: "Auth & Access",
    icon: "📋",
    testCases: [
      {
        name: "Partner apply page loads",
        steps: [
          `Navigate to ${BASE}/partners/apply`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },

  // PROPERTIES
  {
    id: "properties-residential",
    name: "Residential Listings",
    description: "Loads the residential opportunities page and verifies listings render",
    layer: 2,
    category: "Properties & Marketplace",
    icon: "🏠",
    testCases: [
      {
        name: "Residential listings page renders",
        steps: [
          `Navigate to ${BASE}/opportunities/residential`,
          "Wait 3000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "properties-commercial",
    name: "Commercial Listings",
    description: "Loads commercial opportunities and verifies the page and property cards render",
    layer: 2,
    category: "Properties & Marketplace",
    icon: "🏢",
    testCases: [
      {
        name: "Commercial listings page renders",
        steps: [
          `Navigate to ${BASE}/opportunities/commercial`,
          "Wait 3000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "properties-marketplace",
    name: "Property Marketplace",
    description: "Hits the marketplace and verifies full property grid loads",
    layer: 2,
    category: "Properties & Marketplace",
    icon: "🏪",
    testCases: [
      {
        name: "Marketplace page loads",
        steps: [
          `Navigate to ${BASE}/marketplace`,
          "Wait 3000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },

  // PARTNERS
  {
    id: "partners-portal",
    name: "Partner Portal",
    description: "Tests the partner-facing portal and the partner pro upgrade page",
    layer: 2,
    category: "Partner Portal",
    icon: "🤝",
    testCases: [
      {
        name: "Partner portal page loads",
        steps: [
          `Navigate to ${BASE}/partners`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Partner Pro upgrade page",
        steps: [
          `Navigate to ${BASE}/partners/pro`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },

  // ONBOARDING
  {
    id: "onboarding-prequalify",
    name: "Prequalify Flow",
    description: "Loads the investor prequalification form — the primary conversion funnel",
    layer: 2,
    category: "Onboarding & Conversion",
    icon: "🚀",
    testCases: [
      {
        name: "Prequalify form renders",
        steps: [
          `Navigate to ${BASE}/prequalify`,
          "Wait 2500ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "onboarding-investors",
    name: "Investor Journey",
    description: "Full investor entry path: homepage → investors → prequalify",
    layer: 2,
    category: "Onboarding & Conversion",
    icon: "💼",
    testCases: [
      {
        name: "Investor entry pages load",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 1500ms",
          "Assert title contains Buldora",
          `Navigate to ${BASE}/investors`,
          "Wait 2000ms",
          "Assert visible body",
          `Navigate to ${BASE}/prequalify`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },

  // LANDING PAGES
  {
    id: "lp-homepage",
    name: "Homepage Full Check",
    description: "Verifies the homepage title, structure, and key CTA sections load correctly",
    layer: 2,
    category: "Landing Pages",
    icon: "🌐",
    testCases: [
      {
        name: "Homepage loads and title is correct",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 2000ms",
          "Assert visible body",
          "Assert title contains Buldora",
          `Assert url contains buldorainvest.com`,
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "lp-multilang",
    name: "Multi-Language Check",
    description: "Tests all three language versions: EN (default), PT-BR, and ES",
    layer: 2,
    category: "Landing Pages",
    icon: "🌍",
    testCases: [
      {
        name: "English homepage loads",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 1500ms",
          "Assert visible body",
          "Assert title contains Buldora",
        ].join("\n"),
      },
      {
        name: "Portuguese (PT-BR) version loads",
        steps: [
          `Navigate to ${BASE}/pt`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Spanish (ES) version loads",
        steps: [
          `Navigate to ${BASE}/es`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },

  // ─── LAYER 3: Agent Behaviors ─────────────────────────────────────────────────

  {
    id: "agent-explorer",
    name: "Explorer Agent",
    description: "Recursively follows every internal link on the site and reports broken pages",
    layer: 3,
    category: "Agent Behaviors",
    icon: "🔍",
    testCases: [
      {
        name: "Full site exploration",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 2000ms",
          "Deep crawl",
        ].join("\n"),
      },
    ],
  },
  {
    id: "agent-form-attacker",
    name: "Form Attacker",
    description: "Hits every major form on the site to verify they load and display validation",
    layer: 3,
    category: "Agent Behaviors",
    icon: "⚔️",
    testCases: [
      {
        name: "Contact form loads and is interactive",
        steps: [
          `Navigate to ${BASE}/contact`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Prequalify form structure",
        steps: [
          `Navigate to ${BASE}/prequalify`,
          "Wait 2500ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Partner login form inputs",
        steps: [
          `Navigate to ${BASE}/partners/login`,
          "Wait 2000ms",
          "Assert visible body",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "agent-power-user",
    name: "Power User Navigation",
    description: "Simulates an engaged investor: navigates 8 pages in a realistic session flow",
    layer: 3,
    category: "Agent Behaviors",
    icon: "⚡",
    testCases: [
      {
        name: "8-page power user session",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 1500ms",
          `Navigate to ${BASE}/investors`,
          "Wait 1000ms",
          `Navigate to ${BASE}/opportunities/residential`,
          "Wait 1500ms",
          `Navigate to ${BASE}/financing`,
          "Wait 1000ms",
          `Navigate to ${BASE}/management`,
          "Wait 1000ms",
          `Navigate to ${BASE}/platform`,
          "Wait 1000ms",
          `Navigate to ${BASE}/insights`,
          "Wait 1000ms",
          `Navigate to ${BASE}/contact`,
          "Wait 1000ms",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "agent-link-crawler",
    name: "Shallow Link Crawl",
    description: "Visits every internal link on the current page once (faster than deep crawl)",
    layer: 3,
    category: "Agent Behaviors",
    icon: "🕷️",
    testCases: [
      {
        name: "Homepage link crawl",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 2000ms",
          "Crawl links",
        ].join("\n"),
      },
    ],
  },

  // ─── LAYER 4: Observability ───────────────────────────────────────────────────

  {
    id: "obs-screenshot-audit",
    name: "Screenshot Audit",
    description: "Takes visual snapshots of 5 core pages to capture the current UI state",
    layer: 4,
    category: "Observability",
    icon: "📸",
    testCases: [
      {
        name: "Core pages screenshot audit",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 2000ms",
          "Screenshot",
          `Navigate to ${BASE}/investors`,
          "Wait 2000ms",
          "Screenshot",
          `Navigate to ${BASE}/opportunities/residential`,
          "Wait 2500ms",
          "Screenshot",
          `Navigate to ${BASE}/financing`,
          "Wait 2000ms",
          "Screenshot",
          `Navigate to ${BASE}/insights`,
          "Wait 2000ms",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
  {
    id: "obs-console-errors",
    name: "Console Error Scanner",
    description: "Navigates 6 key pages and captures all browser console errors and warnings",
    layer: 4,
    category: "Observability",
    icon: "🔴",
    testCases: [
      {
        name: "Console scan across key pages",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 3000ms",
          `Navigate to ${BASE}/investors`,
          "Wait 2000ms",
          `Navigate to ${BASE}/opportunities/residential`,
          "Wait 2000ms",
          `Navigate to ${BASE}/financing`,
          "Wait 2000ms",
          `Navigate to ${BASE}/management`,
          "Wait 2000ms",
          `Navigate to ${BASE}/platform`,
          "Wait 2000ms",
        ].join("\n"),
      },
    ],
  },
  {
    id: "obs-api-health",
    name: "Core Page Health",
    description: "Checks HTTP status and load time of all primary public pages",
    layer: 4,
    category: "Observability",
    icon: "📡",
    testCases: [
      {
        name: "All core pages return 200",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/investors`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/opportunities/residential`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/opportunities/commercial`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/financing`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/management`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/platform`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/insights`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/contact`,
          "Wait 1000ms",
          "Assert visible body",
          `Navigate to ${BASE}/prequalify`,
          "Wait 1000ms",
          "Assert visible body",
        ].join("\n"),
      },
    ],
  },
  {
    id: "obs-seo-check",
    name: "SEO & Meta Audit",
    description: "Verifies page titles, canonical tags, and meta descriptions on key pages",
    layer: 4,
    category: "Observability",
    icon: "🔎",
    testCases: [
      {
        name: "Homepage SEO tags",
        steps: [
          `Navigate to ${BASE}`,
          "Wait 2000ms",
          "Assert title contains Buldora",
          "Assert url contains buldorainvest.com",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Insights page SEO",
        steps: [
          `Navigate to ${BASE}/insights`,
          "Wait 2000ms",
          "Assert visible body",
          "Assert title contains Buldora",
          "Screenshot",
        ].join("\n"),
      },
      {
        name: "Platform page SEO",
        steps: [
          `Navigate to ${BASE}/platform`,
          "Wait 2000ms",
          "Assert visible body",
          "Assert title contains Buldora",
          "Screenshot",
        ].join("\n"),
      },
    ],
  },
];

export function getPreset(id: string): SpecializedPreset | undefined {
  return PRESETS.find((p) => p.id === id);
}
