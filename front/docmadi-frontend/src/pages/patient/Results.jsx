import { LineChart, Scale, Activity, Thermometer, Droplets } from "lucide-react";
import { PageHeader, Card, ChartPlaceholder } from "../../components/Ui.jsx";

/**
 * ÉVOLUTION DES DONNÉES (UC11)
 * DONNÉES : remplacer chaque <ChartPlaceholder> par un graphique (ex. bibliothèque "recharts")
 *           alimenté par GET /api/patient/measures?type=poids|tension|temperature|diurese
 */
export default function Results() {
  return (
    <>
      <PageHeader icon={LineChart} title="Mes résultats" subtitle="L'évolution de vos données dans le temps." />
      <div className="cards">
        <Card icon={Scale} title="Poids"><ChartPlaceholder icon={LineChart} label="Graphique du poids" /></Card>
        <Card icon={Activity} title="Tension"><ChartPlaceholder icon={LineChart} label="Graphique de la tension" /></Card>
        <Card icon={Thermometer} title="Température"><ChartPlaceholder icon={LineChart} label="Graphique de la température" /></Card>
        <Card icon={Droplets} title="Diurèse"><ChartPlaceholder icon={LineChart} label="Graphique de la diurèse" /></Card>
      </div>
    </>
  );
}
