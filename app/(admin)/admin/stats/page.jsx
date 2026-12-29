import VeyloStats from "./_components/veylo-stats";
import { getDashboardData } from "@/actions/admin";

export const metadata = {
  title: "Veylo | Estadísticas",
  description: "Consulta las estadísticas de la agencia.",
};

export default async function StatsPage() {
  const stats = await getDashboardData();
  if (!stats || !stats.success) {
    return <div className="p-8 text-red-500">No se pudieron cargar las estadísticas.</div>;
  }
  const { cars, testDrives } = stats.data;
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Estadísticas</h1>
      <VeyloStats cars={cars} testDrives={testDrives} />
    </div>
  );
}
