import { BarList } from "../components/BarList";
import { ColorScale } from "../components/ColorScale";
import { MapKey } from "../components/MapKey";
import { MapPin } from "../components/MapPin";
import { RentHistory } from "../components/RentHistory";
import { RentStrip } from "../components/RentStrip";
import { Part, Sample, Samples } from "./parts";

const RENTS_NEARBY = [
  2400, 2562, 2755, 2795, 3970, 4574, 4624, 4643, 4646, 4698, 4712, 4727, 4760, 4808, 4835, 4839, 4890, 4897, 4900,
  4904, 4909, 4922, 4953, 4987, 5049, 5074, 5131, 5199, 5263, 5347, 5366,
];
const RENTS_BY_YEAR = [
  2823, 3104, 3237, 3289, 3419, 3464, 3407, 3401, 3430, 3604, 3240, 3394, 4315, 4311, 4442, 4647, 4888,
];

export function Maps() {
  return (
    <div className="cols">
      <div>
        <Part title="MapPin" note="A pointed tag for a rent, a square for a building, a round sign for a stop.">
          <Samples>
            <Sample name="A home">
              <MapPin pin={{ kind: "home" }} />
            </Sample>
            <Sample name="Its rent">
              <MapPin pin={{ kind: "rent", rent: 4574 }} />
            </Sample>
            <Sample name="Chosen">
              <MapPin pin={{ kind: "rent", rent: 4574, isChosen: true }} />
            </Sample>
            <Sample name="Opens later">
              <MapPin pin={{ kind: "rent", rent: 4574, notOpenYet: true }} />
            </Sample>
            <Sample name="Many homes">
              <MapPin pin={{ kind: "many", count: 23 }} />
            </Sample>
            <Sample name="Many, none to rent">
              <MapPin pin={{ kind: "many", count: 12345, isQuiet: true }} />
            </Sample>
            <Sample name="A building">
              <MapPin pin={{ kind: "building" }} />
            </Sample>
            <Sample name="A building, chosen">
              <MapPin pin={{ kind: "building", isChosen: true }} />
            </Sample>
            <Sample name="Subway stop">
              <MapPin pin={{ kind: "stop", mode: "subway" }} />
            </Sample>
            <Sample name="Bike docks">
              <MapPin pin={{ kind: "stop", mode: "bike" }} />
            </Sample>
            <Sample name="Ferry landing">
              <MapPin pin={{ kind: "stop", mode: "ferry" }} />
            </Sample>
            <Sample name="Saved">
              <MapPin pin={{ kind: "saved" }} />
            </Sample>
          </Samples>
        </Part>
        <Part title="MapKey">
          <MapKey show={["A C E", "N Q R W", "Ferry", "Bus", "Commuter rail"]} />
        </Part>
        <Part title="ColorScale">
          <ColorScale lowLabel="Few homes" highLabel="Many homes" />
        </Part>
      </div>
      <div>
        <Part title="RentStrip" note="Each line is one home to rent.">
          <RentStrip rents={RENTS_NEARBY} thisRent={4574} groupName="1 bed in Midtown West" />
        </Part>
        <Part title="RentHistory" note="Point at a year, or use the arrow keys.">
          <RentHistory label="Middle rent, 1 bed, Midtown West" rents={RENTS_BY_YEAR} firstYear={2010} />
        </Part>
        <Part title="BarList" note="Homes in the sample, by borough.">
          <BarList
            bars={[
              { label: "Manhattan", value: 479 },
              { label: "Queens", value: 83 },
              { label: "Brooklyn", value: 78 },
              { label: "Bronx", value: 6 },
            ]}
          />
        </Part>
      </div>
    </div>
  );
}
