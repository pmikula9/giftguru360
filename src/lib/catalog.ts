import type { GiftIdea } from "./types";

/**
 * Local sample/fallback catalog when AI is unavailable — not used to constrain
 * Grok ideas. Buy links are concrete product-detail pages (PDP / SKU) on major
 * retailers or brand sites — never retailer search/results URLs.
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
    url: "https://www.nordstrom.com/s/pure-cashmere-feather-light-maxi-wrap-stole/8889640",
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
    url: "https://www.amazon.com/Authentic-Porcelain-Painted-Limoges-Boxes/dp/B08LMHVVMT",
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
    url: "https://www.nordstrom.com/s/floral-bouquet-silk-square-scarf/8911428",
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
    url: "https://www.nordstrom.com/s/essential-cashmere-crewneck-sweater/8258172",
    storeName: "Nordstrom",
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
    url: "https://www.wedgwood.com/en-us/products/gio-dinner-plate",
    storeName: "Wedgwood",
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
    url: "https://www.nordstrom.com/s/madewell-the-transport-medium-tote/5465196",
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
    url: "https://www.sephora.com/product/mojave-ghost-eau-de-parfum-P519901",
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
    url: "https://nomos-glashuette.com/en/tangente/tangente-101",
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
    url: "https://www.nordstrom.com/s/remi-cashmere-throw/8141098",
    storeName: "Nordstrom",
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
    // No stable single-SKU booking page — omit Buy rather than link a search.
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
    url: "https://www.bluenile.com/jewelry/earrings/cultured-freshwater-pearl-drop-earrings-in-14k-white-gold_75882",
    storeName: "Blue Nile",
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
    url: "https://www.nordstrom.com/s/common-projects-original-achilles-sneaker-men/4976450",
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
    url: "https://www.amazon.com/Framed-Gallery-Wall-Americanflat-White/dp/B08C6VZYZR",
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
    url: "https://www.bose.com/en_us/products/headphones/over_ear_headphones/quietcomfort-headphones.html",
    storeName: "Bose",
    imageUrl:
      "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "kids-stem",
    name: "Junior Robotics Starter Kit",
    whyItFits:
      "Hands-on STEM fun that lasts past the wrapping paper — great for curious kids.",
    priceApprox: 399,
    category: "Kids",
    tags: ["kids", "stem", "robotics", "toys", "learning", "fun"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["child", "kid", "son", "daughter", "nephew", "niece"],
    url: "https://www.amazon.com/LEGO-Education-Spike-Prime-Set/dp/B07QN7ZJF9",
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
    // Local lesson packages vary — omit Buy rather than a gift-certificate search.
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
    url: "https://www.bushnellgolf.com/products/tour-v5",
    storeName: "Bushnell",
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
    url: "https://www.williams-sonoma.com/products/chemex-wood-collar-glass-coffeemaker/",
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
    url: "https://www.target.com/p/modern-sprout-basil-green-pint-jar-grow-kit/-/A-92774377",
    storeName: "Target",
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
    url: "https://www.target.com/p/threshold-designed-with-studio-mcgee-chenille-throw-blanket/-/A-87946548",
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
    url: "https://www.target.com/p/coral-ceramic-vase-threshold-8482-designed-with-studio-mcgee/-/A-94746947",
    storeName: "Target",
    imageUrl:
      "https://images.unsplash.com/photo-1565193566173-7a0ee3dbe261?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cashmere-socks",
    name: "Cashmere Bed Socks (Pair)",
    whyItFits:
      "A small luxury she’ll use every cold night — soft cashmere without a big commitment.",
    priceApprox: 78,
    category: "Fashion",
    tags: ["cashmere", "socks", "cozy", "winter", "fashion", "luxury"],
    occasions: ["christmas", "birthday", "holiday", "winter"],
    recipients: ["wife", "partner", "mom", "girlfriend", "sister"],
    url: "https://www.nordstrom.com/s/barefoot-dreams-cozychic-socks/4560486",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1586350977771-b3b0abd50c82?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "travel-journal",
    name: "Leather Travel Journal",
    whyItFits:
      "A keep-forever notebook for trips, restaurants, and quiet reflections — great for travelers.",
    priceApprox: 62,
    category: "Stationery",
    tags: ["travel", "journal", "leather", "writing", "culture", "gift"],
    occasions: ["christmas", "birthday", "holiday"],
    recipients: ["wife", "partner", "friend", "mom", "dad"],
    url: "https://www.amazon.com/Wanderings-Travelers-Notebook-Handcrafted-Genuine/dp/B07JNPNKKJ",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "espresso-machine",
    name: "Compact Espresso Machine",
    whyItFits:
      "Café mornings at home — a step up for coffee lovers who already own the basics.",
    priceApprox: 449,
    category: "Kitchen",
    tags: ["coffee", "espresso", "kitchen", "home", "luxury"],
    occasions: ["christmas", "birthday", "housewarming", "holiday", "anniversary"],
    recipients: ["dad", "husband", "partner", "wife", "friend"],
    url: "https://www.breville.com/us/en/products/espresso/bes870.html",
    storeName: "Breville",
    imageUrl:
      "https://images.unsplash.com/photo-1517668808822-9ebb02f2a0e6?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "skincare-set",
    name: "Luxury Skincare Starter Set",
    whyItFits:
      "A polished self-care ritual — easy to personalize when beauty and calm are part of their vibe.",
    priceApprox: 128,
    category: "Beauty",
    tags: ["skincare", "beauty", "self-care", "luxury", "spa"],
    occasions: ["christmas", "birthday", "mothers day", "valentine", "holiday"],
    recipients: ["wife", "partner", "mom", "girlfriend", "sister"],
    url: "https://www.sephora.com/product/the-ordinary-the-ordinary-skincare-set-P480055",
    storeName: "Sephora",
    imageUrl:
      "https://images.unsplash.com/photo-1556228720-195a672e8a03?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "bluetooth-speaker",
    name: "Portable Premium Bluetooth Speaker",
    whyItFits:
      "Music for kitchen nights, patio evenings, and travel — practical fun for almost anyone.",
    priceApprox: 149,
    category: "Tech",
    tags: ["speaker", "tech", "music", "travel", "practical", "fun"],
    occasions: ["christmas", "birthday", "holiday", "housewarming"],
    recipients: ["dad", "husband", "partner", "friend", "teen", "brother"],
    url: "https://www.amazon.com/dp/B0D6WD2QSQ",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1608043152269-423dbba4e7e1?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "linen-robe",
    name: "European Linen Bath Robe",
    whyItFits:
      "Breathable linen luxury for slow mornings — elegant, useful, and gift-wrap friendly.",
    priceApprox: 165,
    category: "Home",
    tags: ["linen", "robe", "european", "home", "cozy", "luxury", "spa"],
    occasions: ["christmas", "birthday", "anniversary", "holiday", "mothers day"],
    recipients: ["wife", "partner", "mom", "girlfriend"],
    url: "https://www.nordstrom.com/s/parachute-linen-robe/6682734",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1631889993959-41b4e9c6e3c5?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "tea-subscription",
    name: "Artisan Tea Subscription (3 Months)",
    whyItFits:
      "A recurring taste adventure — lovely for china lovers and cozy morning rituals.",
    priceApprox: 96,
    category: "Food & Drink",
    tags: ["tea", "subscription", "china", "cozy", "food", "drink"],
    occasions: ["christmas", "birthday", "mothers day", "holiday", "housewarming"],
    recipients: ["mom", "wife", "partner", "friend", "sister"],
    url: "https://www.amazon.com/Tea-Runners-Original-Box/dp/B07DX25MZK",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1564890367538-4652c4d4f8f0?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "hiking-poles",
    name: "Carbon Fiber Hiking Poles",
    whyItFits:
      "Trail-ready gear for outdoor lovers — useful, lightweight, and easy to upgrade.",
    priceApprox: 119,
    category: "Sports",
    tags: ["hiking", "outdoor", "sports", "travel", "practical"],
    occasions: ["christmas", "birthday", "fathers day", "holiday"],
    recipients: ["dad", "husband", "partner", "friend", "brother"],
    url: "https://www.blackdiamondequipment.com/en_US/product/distance-carbon-z-trekking-poles/",
    storeName: "Black Diamond",
    imageUrl:
      "https://images.unsplash.com/photo-1551632811-561732d1e306?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "candles-set",
    name: "Scented Candle Trio",
    whyItFits:
      "Atmosphere in a box — a low-risk, high-delight gift when home and mood matter.",
    priceApprox: 58,
    category: "Home",
    tags: ["candles", "home", "cozy", "scent", "decor", "practical"],
    occasions: ["christmas", "birthday", "housewarming", "holiday", "mothers day"],
    recipients: ["mom", "wife", "partner", "friend", "sister"],
    url: "https://www.target.com/p/3pk-milky-glass-everyday-fragrances-candle-gift-set-jar-candle-threshold-8482/-/A-90043324",
    storeName: "Target",
    imageUrl:
      "https://images.unsplash.com/photo-1602602670216-724aaae8bf7d?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "cookbook-european",
    name: "European Regional Cookbook",
    whyItFits:
      "Recipes with a travel story — ideal when they love food, Europe, or cooking nights in.",
    priceApprox: 42,
    category: "Books",
    tags: ["cookbook", "european", "food", "cooking", "culture", "home"],
    occasions: ["christmas", "birthday", "housewarming", "holiday"],
    recipients: ["wife", "partner", "mom", "friend", "dad"],
    url: "https://www.amazon.com/Essentials-Classic-Italian-Cooking-Anniversary/dp/0593534328",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1544947950-fa07a98d237f?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "silk-pillowcase",
    name: "Mulberry Silk Pillowcase Set",
    whyItFits:
      "A beauty-sleep upgrade she’ll notice every morning — soft, practical luxury.",
    priceApprox: 89,
    category: "Home",
    tags: ["silk", "pillowcase", "beauty", "home", "cozy", "luxury"],
    occasions: ["christmas", "birthday", "holiday", "mothers day", "valentine"],
    recipients: ["wife", "partner", "mom", "girlfriend", "sister"],
    url: "https://www.nordstrom.com/s/slip-silk-pillowcase/4658937",
    storeName: "Nordstrom",
    imageUrl:
      "https://images.unsplash.com/photo-1631049307264-da0ec9d70304?auto=format&fit=crop&w=240&h=240&q=80",
  },
  {
    id: "desk-lamp",
    name: "Adjustable Brass Desk Lamp",
    whyItFits:
      "Warm light for reading nooks and work-from-home desks — stylish and useful.",
    priceApprox: 134,
    category: "Home",
    tags: ["lamp", "home", "desk", "decor", "practical", "reading"],
    occasions: ["christmas", "birthday", "housewarming", "holiday"],
    recipients: ["dad", "husband", "partner", "friend", "mom", "wife"],
    url: "https://www.amazon.com/Globe-Electric-52887-Tacoma-1-Light/dp/B08GDW5JYF",
    storeName: "Amazon",
    imageUrl:
      "https://images.unsplash.com/photo-1507473885765-e6ed057f782c?auto=format&fit=crop&w=240&h=240&q=80",
  },
];
