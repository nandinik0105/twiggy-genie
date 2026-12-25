import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { recommendations, Reading } from "../../server/src/recommendations.js";
import { api, money, statusLabel } from "./api.js";
import { DishRow } from "./shop.js";

type Picks = Awaited<ReturnType<typeof recommendations>>;
const titles: Record<Picks["period"], string> = {
  breakfast: "Breakfast ideas", lunch: "Lunch picks", snack: "Afternoon snacks", dinner: "Dinner ideas", late_night: "Late-night picks"
};
function condition(reading: Reading) {
  if (reading.code >= 95) return "Thunderstorms";
  if (reading.kind === "rain") return "Rain or precipitation";
  if (reading.code === 0) return "Clear";
  return reading.code >= 45 ? "Fog" : "Cloudy";
}
export function Recommendations() {
  const [data, setData] = useState<Picks>();
  useEffect(() => {
    let alive = true;
    void api<Picks>("/api/recommendations").then(result => { if (alive) setData(result); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);
  if (!data || !data.dishes.length && !data.weather) return null;
  return <section className="panel genie-picks" aria-label="Meal recommendations">
    {data.weather && <small>{data.city} · {Math.round(data.weather.temperature_c)}°C · {condition(data.weather)}
      {" · "}<time dateTime={data.weather.at}>{new Date(data.weather.at).toLocaleTimeString("en-IN", { timeZone: "Asia/Kolkata",
        hour: "numeric", minute: "2-digit" })}</time>{" · "}<a href="https://open-meteo.com/">Open-Meteo</a></small>}
    {data.dishes.length > 0 && <>
      <h2>{titles[data.period]}</h2>
      {!data.weather && <small>Live weather unavailable</small>}
      {data.dishes.map(result => <article key={result.dish.dish_id}>
        <Link className="text-link" to={"/explore/" + result.restaurant_id}>{result.restaurant}</Link>
        <small> · {result.rating.toFixed(1)} restaurant rating · {statusLabel(result.dish.diet)} · {money(result.dish.price)}</small>
        <DishRow dish={result.dish} compact />
      </article>)}
    </>}
  </section>;
}
