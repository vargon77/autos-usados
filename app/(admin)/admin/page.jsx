import { Dashboard } from "./_components/dashboard";
import { getDashboardData } from "@/actions/admin";

export const metadata = {
  title: "Autotianguis Metepec | Administración",
  description: "Administra el inventario y las pruebas de manejo.",
};

export default async function AdminDashboardPage() {
  const dashboardData = await getDashboardData();

  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Panel de administración</h1>
      <Dashboard initialData={dashboardData} />
    </div>
  );
}