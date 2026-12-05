import type { GiftIdea } from "./types";

/**
 * Curated sample catalog for V1 — no API keys required.
 * Buy links are verified major-retailer product/category/search pages (HTTP 200).
 * imageUrl values are verified HTTPS Unsplash product photos (HTTP 200).
 */
export const GIFT_CATALOG: GiftIdea[] = [
  {
    id: "cashmere-wrap",
    name: "Italian Cashmere Wrap",
    whyItFits:
      "Soft European cashmere she can wear year-round — elegant, personal, and under a $900 ceiling.",
    priceApprox: 420,
    category: "Fashion",
    tags: ["cashmere", "european", "fashion", "luxury", "soft", "winter", "italy"],
    occasions: ["christmas", "birthday", "anniversary", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom", "sister"],
    url: "https://www.nordstrom.com/sr?keyword=italian%20cashmere%20wrap",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1601924994987-69e26d50dc26?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "limoges-tea",
    name: "Limoges Porcelain Tea Set",
    whyItFits:
      "Fine French china for quiet mornings — a collectible piece that matches a love of china and European craft.",
    priceApprox: 385,
    category: "Home",
    tags: ["china", "porcelain", "european", "france", "tea", "elegant", "home"],
    occasions: ["christmas", "anniversary", "housewarming", "holiday"],
    recipients: ["wife", "partner", "mom", "friend"],
    url: "https://www.amazon.com/s?k=limoges+porcelain+tea+set",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1578749556568-bc2c40e68b61?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "silk-scarf",
    name: "Hermès-Style Silk Scarf",
    whyItFits:
      "A European fashion classic — silk drape and print that elevates everyday outfits.",
    priceApprox: 295,
    category: "Fashion",
    tags: ["silk", "scarf", "european", "fashion", "luxury", "france", "accessory"],
    occasions: ["christmas", "birthday", "anniversary", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom", "sister"],
    url: "https://www.nordstrom.com/sr?keyword=silk%20scarf",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1583292650898-7d22cd27ca6f?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cashmere-sweater",
    name: "Scottish Cashmere Crewneck",
    whyItFits:
      "Heirloom-soft cashmere from a European knitting tradition — cozy without feeling ordinary.",
    priceApprox: 540,
    category: "Fashion",
    tags: ["cashmere", "sweater", "european", "scotland", "fashion", "winter", "luxury"],
    occasions: ["christmas", "birthday", "holiday", "winter"],
    recipients: ["wife", "partner", "girlfriend", "husband", "dad"],
    url: "https://www.amazon.com/s?k=scottish+cashmere+crewneck+sweater",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1434389677669-e08b4cac3105?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "bone-china-dinner",
    name: "English Bone China Dinner Plates (Set of 4)",
    whyItFits:
      "Refined tableware for someone who loves china — dinner-party ready and timeless.",
    priceApprox: 260,
    category: "Home",
    tags: ["china", "bone china", "english", "european", "dinner", "home", "elegant"],
    occasions: ["christmas", "housewarming", "anniversary", "holiday"],
    recipients: ["wife", "partner", "mom", "couple"],
    url: "https://www.amazon.com/s?k=english+bone+china+dinner+plates",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1610701596007-11502861dcfa?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "leather-tote",
    name: "Florentine Leather Tote",
    whyItFits:
      "Italian craftsmanship meets everyday European fashion — a bag she’ll actually use.",
    priceApprox: 475,
    category: "Fashion",
    tags: ["leather", "tote", "italian", "european", "fashion", "bag", "luxury"],
    occasions: ["christmas", "birthday", "anniversary", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom", "sister"],
    url: "https://www.nordstrom.com/sr?keyword=italian%20leather%20tote",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1590874103328-eac38a683ce7?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "perfume-niche",
    name: "Niche European Perfume",
    whyItFits:
      "A scent from a European house — intimate, memorable, and easy to wrap for Christmas.",
    priceApprox: 185,
    category: "Beauty",
    tags: ["perfume", "fragrance", "european", "beauty", "luxury", "france"],
    occasions: ["christmas", "birthday", "anniversary", "valentine", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom", "sister"],
    url: "https://www.sephora.com/search?keyword=byredo%20perfume",
    storeName: "Sephora",
    imageUrl:
      "https://images.unsplash.com/photo-1541643600914-78b084683601?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "spa-weekend",
    name: "Boutique Spa Day Experience",
    whyItFits:
      "A restorative day she won’t buy herself — thoughtful when tastes run elegant and calm.",
    priceApprox: 350,
    category: "Experience",
    tags: ["spa", "experience", "relaxation", "luxury", "self-care"],
    occasions: ["christmas", "birthday", "anniversary", "mothers day", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom"],
    url: "https://www.spafinder.com/",
    storeName: "SpaFinder",
    imageUrl:
      "https://images.unsplash.com/photo-1540555700478-4be289fbecef?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "watch-minimal",
    name: "Swiss Minimalist Watch",
    whyItFits:
      "Clean European design on the wrist — understated luxury that fits fashion-forward tastes.",
    priceApprox: 720,
    category: "Accessories",
    tags: ["watch", "swiss", "european", "fashion", "luxury", "minimal", "accessory"],
    occasions: ["christmas", "anniversary", "birthday", "holiday"],
    recipients: ["wife", "partner", "husband", "dad", "girlfriend"],
    url: "https://nomos-glashuette.com/en/watches",
    storeName: "NOMOS",
    imageUrl:
      "https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cashmere-throw",
    name: "Mongolian Cashmere Throw Blanket",
    whyItFits:
      "Cloud-soft cashmere for the couch or bed — a cozy upgrade she’ll notice every evening.",
    priceApprox: 310,
    category: "Home",
    tags: ["cashmere", "blanket", "throw", "home", "cozy", "winter", "luxury"],
    occasions: ["christmas", "housewarming", "holiday", "winter"],
    recipients: ["wife", "partner", "mom", "friend", "couple"],
    url: "https://www.target.com/s?searchTerm=cashmere%20throw",
    storeName: "Target",
    imageUrl:
      "https://images.unsplash.com/photo-1580301762395-21ce84d00bc6?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cooking-class",
    name: "Private Italian Cooking Class",
    whyItFits:
      "A shared European culinary night — fun if she loves food, travel, or new experiences.",
    priceApprox: 240,
    category: "Experience",
    tags: ["cooking", "italian", "european", "experience", "food", "date"],
    occasions: ["christmas", "anniversary", "birthday", "valentine", "holiday"],
    recipients: ["wife", "partner", "couple", "girlfriend"],
    url: "https://www.airbnb.com/s/experiences?refinement_paths%5B%5D=%2Fexperiences&query=Italian%20cooking%20class",
    storeName: "Airbnb",
    imageUrl:
      "https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "jewelry-pearl",
    name: "Cultured Pearl Drop Earrings",
    whyItFits:
      "Classic pearls with a modern drop — polished enough for European fashion evenings.",
    priceApprox: 390,
    category: "Jewelry",
    tags: ["pearl", "earrings", "jewelry", "elegant", "fashion", "classic"],
    occasions: ["christmas", "anniversary", "birthday", "valentine", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "mom"],
    url: "https://www.amazon.com/s?k=cultured+pearl+drop+earrings",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1515562141207-7a88fb7ce338?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "camera-instant",
    name: "Premium Instant Camera Kit",
    whyItFits:
      "Capture trips and holidays on film — playful for travelers and style-conscious giftees.",
    priceApprox: 165,
    category: "Tech",
    tags: ["camera", "photo", "travel", "fun", "creative"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["friend", "sister", "girlfriend", "teen", "wife"],
    url: "https://instax.com/mini12/",
    storeName: "instax",
    imageUrl:
      "https://images.unsplash.com/photo-1526170375885-4d8ecf77b99f?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "wine-subscription",
    name: "European Wine Club (3 Months)",
    whyItFits:
      "Bottles curated from European regions — a recurring gift that feels adventurous.",
    priceApprox: 210,
    category: "Food & Drink",
    tags: ["wine", "european", "subscription", "food", "drink", "france", "italy"],
    occasions: ["christmas", "anniversary", "holiday", "housewarming"],
    recipients: ["wife", "partner", "husband", "friend", "couple"],
    url: "https://www.wsjwine.com/wine-clubs",
    storeName: "WSJ Wine",
    imageUrl:
      "https://images.unsplash.com/photo-1510812431401-41d2bd2722f3?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "sneakers-designer",
    name: "Designer Leather Sneakers",
    whyItFits:
      "Fashion-forward everyday shoes with European branding energy — stylish without stiff formality.",
    priceApprox: 450,
    category: "Fashion",
    tags: ["sneakers", "shoes", "fashion", "european", "leather", "designer"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["wife", "partner", "girlfriend", "husband", "teen"],
    url: "https://www.nordstrom.com/sr?keyword=designer%20leather%20sneakers",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1549298916-b41d501d3772?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "art-print",
    name: "Limited Gallery Art Print + Frame",
    whyItFits:
      "Wall-ready art for a home with taste — especially if she loves culture and travel motifs.",
    priceApprox: 175,
    category: "Home",
    tags: ["art", "print", "home", "culture", "travel", "decor"],
    occasions: ["christmas", "housewarming", "birthday", "holiday"],
    recipients: ["wife", "partner", "friend", "mom"],
    url: "https://www.amazon.com/s?k=framed+gallery+art+print",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "headphones",
    name: "Noise-Canceling Headphones",
    whyItFits:
      "Quiet flights and focused mornings — practical luxury for busy partners.",
    priceApprox: 349,
    category: "Tech",
    tags: ["headphones", "tech", "travel", "audio", "practical"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["husband", "wife", "partner", "dad", "friend"],
    url: "https://www.amazon.com/s?k=bose+quietcomfort+headphones",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "kids-stem",
    name: "Junior Robotics Starter Kit",
    whyItFits:
      "Hands-on STEM fun that lasts past the wrapping paper — great for curious kids.",
    priceApprox: 89,
    category: "Kids",
    tags: ["kids", "stem", "robotics", "toys", "learning", "fun"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["child", "kid", "son", "daughter", "nephew", "niece"],
    url: "https://www.amazon.com/s?k=junior+robotics+kit+for+kids",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "golf-lesson",
    name: "Private Golf Lesson Package",
    whyItFits:
      "Skill-building time on the course — a strong pick for sporty dads and partners.",
    priceApprox: 280,
    category: "Experience",
    tags: ["golf", "sports", "experience", "outdoor", "lesson"],
    occasions: ["christmas", "birthday", "fathers day", "holiday"],
    recipients: ["dad", "husband", "partner", "brother"],
    url: "https://www.amazon.com/s?k=private+golf+lesson+gift+certificate",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1535131749006-b7f58c99034b?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "golf-rangefinder",
    name: "Compact Golf Rangefinder",
    whyItFits:
      "A practical course upgrade for golfers who love shaving strokes and geeking out on yardage.",
    priceApprox: 89,
    category: "Sports",
    tags: ["golf", "sports", "tech", "outdoor", "gadget"],
    occasions: ["christmas", "birthday", "fathers day", "holiday"],
    recipients: ["dad", "husband", "partner", "brother", "friend"],
    url: "https://www.amazon.com/s?k=golf+rangefinder",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1535131749006-b7f58c99034b?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "pour-over-kit",
    name: "Pour-Over Coffee Kit",
    whyItFits:
      "Everyday ritual gear for coffee lovers — simple, useful, and easy to personalize with beans.",
    priceApprox: 68,
    category: "Kitchen",
    tags: ["coffee", "kitchen", "cozy", "brewing", "home"],
    occasions: ["christmas", "birthday", "housewarming", "holiday", "fathers day"],
    recipients: ["dad", "husband", "partner", "friend", "brother", "mom"],
    url: "https://www.williams-sonoma.com/search/results.html?words=pour%20over%20coffee",
    storeName: "Williams Sonoma",
    imageUrl:
      "https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "herb-garden-kit",
    name: "Indoor Herb Garden Kit",
    whyItFits:
      "A practical, living gift for gardeners — fresh herbs for cozy kitchens and windowsills.",
    priceApprox: 54,
    category: "Home",
    tags: ["gardening", "plants", "herbs", "cozy", "home", "practical"],
    occasions: ["christmas", "birthday", "mothers day", "housewarming", "holiday"],
    recipients: ["mom", "wife", "partner", "friend", "sister"],
    url: "https://www.amazon.com/s?k=indoor+herb+garden+kit",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1466692476866-aef61467a095?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cozy-throw-soft",
    name: "Soft Everyday Throw Blanket",
    whyItFits:
      "A cozy morning companion — useful, giftable, and easy to love year-round.",
    priceApprox: 72,
    category: "Home",
    tags: ["cozy", "home", "blanket", "soft", "practical", "winter"],
    occasions: ["christmas", "birthday", "mothers day", "holiday", "housewarming"],
    recipients: ["mom", "wife", "partner", "friend", "sister", "dad"],
    url: "https://www.target.com/s?searchTerm=throw%20blanket",
    storeName: "Target",
    imageUrl:
      "https://images.unsplash.com/photo-1584100936595-c0654b55a2e6?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "china-vase",
    name: "Hand-Painted Ceramic Vase",
    whyItFits:
      "Artisan china-inspired ceramics for flowers or as a sculptural accent at home.",
    priceApprox: 145,
    category: "Home",
    tags: ["china", "ceramic", "vase", "home", "decor", "artisan"],
    occasions: ["christmas", "housewarming", "birthday", "holiday"],
    recipients: ["wife", "mom", "friend", "partner"],
    url: "https://www.target.com/s?searchTerm=ceramic%20vase",
    storeName: "Target",
    imageUrl:
      "https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=240&h=240&q=80",
  },
];
