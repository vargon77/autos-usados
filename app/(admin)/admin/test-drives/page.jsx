import { CalendarRange } from "lucide-react";
import { TestDrivesList } from "./_components/test-drive-list";

export const metadata = {
  title: "Pruebas de manejo | Administración",
  description: "Administra las reservaciones de pruebas de manejo.",
};

export default function TestDrivesPage() {
  return (
    <div className="p-6">
      
      <h1 className="text-2xl font-bold mb-6 flex items-center gap-2"> 
        <CalendarRange className="h-6 w-6"/> 
         Agenda de pruebas de manejo
      </h1>
      <TestDrivesList />
    </div>
  );
}