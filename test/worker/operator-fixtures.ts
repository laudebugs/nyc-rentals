function htmlResponse(body: string): Response {
  return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
}

function avalonFixture(): Response {
  const payload = {
    communities: [{ communityId: "NY026", url: "/new-york/brooklyn-apartments/ava-fort-greene" }],
    units: [
      {
        unitId: "AVB-NY026-001-711",
        communityId: "NY026",
        unitName: "711",
        unitStatus: "Available",
        address: { addressLine1: "343 Gold Street Apartment 711", city: "Brooklyn", state: "NY", zip: "11201" },
        bedroomNumber: 0,
        bathroomNumber: 1,
        squareFeet: 496,
        availableDateUnfurnished: "2027-02-15T00:00:00Z",
        startingAtPricesUnfurnished: { prices: { price: 3250 } },
      },
      {
        unitId: "AVB-YONKERS-1",
        communityId: "NY999",
        unitName: "1A",
        unitStatus: "Available",
        address: { addressLine1: "10 Main St", city: "Yonkers", state: "NY", zip: "10701" },
        bedroomNumber: 1,
        startingAtPricesUnfurnished: { prices: { price: 2400 } },
      },
    ],
  };
  return htmlResponse(`<html><script>Fusion.globalContent=${JSON.stringify(payload)};</script></html>`);
}

function rockroseFixture(): Response {
  return htmlResponse(`
    <div class="grid-card__card-content">
      <span class='address'>110 Horatio Street,<br/>Manhattan, NY 10014</span>
      <span class='address'>#215</span>
      <a href="https://rockrose.com/listing/215-2/">View</a>
      <li class='price'>$5,325</li>
      <li class='size'>Studio / 1 Bath</li>
    </div>
  `);
}

function relatedSearchFixture(): Response {
  return htmlResponse(`
    <article class="node--type-unit" data-api-id="31224" data-price="5895">
      <a href="/apartment-rentals/new-york-city/midtown-manhattan/mima/1-bedroom-1-bath-31224">
        <h3 class="title">1 Bedroom, 1 Bath</h3>
      </a>
      <div>Available: 02/10</div>
    </article>
  `);
}

function stonehengeFixture(): Response {
  const jsonld = {
    "@type": "Product",
    name: "Stonehenge LIC 004B - Studio",
    description: "524 sq ft apartment at 42-20 24th Street, Long Island City, NY",
    offers: { price: 3763 },
  };
  return htmlResponse(`<html><script type="application/ld+json">${JSON.stringify(jsonld)}</script></html>`);
}

function udrPricingFixture(): Response {
  const plans = [
    {
      id: 72683,
      Name: "Studio E1E",
      rentMin: 5143,
      bedRooms: 0,
      bathRooms: 1,
      sqFtMin: 449,
      availableDate: "/Date(1802908800000)/",
    },
  ];
  return htmlResponse(
    `<html>"propertyAddress":"120 W. 21st, New York, NY 10011","propertyZip":"10011","floorPlans":${JSON.stringify(plans)}</html>`,
  );
}

export function matchOperatorFixtureResponse(url: string): Response | null {
  if (url.includes("avaloncommunities.com")) return avalonFixture();
  if (url.includes("rockrose.com/availabilities")) return rockroseFixture();
  if (url.includes("relatedrentals.com/search")) return relatedSearchFixture();
  if (url.includes("relatedrentals.com/apartment-rentals/")) {
    return htmlResponse("<html><body>450 West 42nd Street, New York, NY 10036</body></html>");
  }
  if (url.includes("stonehengenyc.com/apartments")) return stonehengeFixture();
  if (url === "https://www.udr.com/new-york-city-apartments/") {
    return htmlResponse(`<a href="/new-york-city-apartments/chelsea/21-chelsea/apartments-pricing/">21 Chelsea</a>`);
  }
  if (url.includes("udr.com/new-york-city-apartments/")) return udrPricingFixture();
  return null;
}
