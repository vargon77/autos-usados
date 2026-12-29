"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard,  Calendar, Cog, LogOut, CarFront, ChartNoAxesCombined as Charts } from "lucide-react";
import { cn } from "@/lib/utils";
import { authClient } from "@/lib/auth-client";
import { useRouter } from "next/navigation";


const routes = [
	{
		label: "Panel",
		icon: LayoutDashboard,
		href: "/admin",
	},
	{
		label: "Autos",
		icon: CarFront,
		href: "/admin/cars",
	},
	{
		label: "Pruebas",
		icon: Calendar,
		href: "/admin/test-drives",
	},
	{
		label: "Estadísticas",
		icon:  Charts,
		href: "/admin/stats",
	},
	{
		label: "Configuración",
		icon: Cog,
		href: "/admin/settings",
	},
];


export const Sidebar = () => {
	const pathname = usePathname();
	const router = useRouter();

	return (
		<>
			<div className="hidden md:flex h-full flex-col overflow-y-auto bg-[#0F2942] text-white shadow-sm border-r border-[#29445D]">
				<div className="p-6">
					<Link href="/admin">
						<h1 className="text-xl font-bold">Administración</h1>
					</Link>
				</div>
				<div className="flex flex-col w-full">
					{routes.map((route) => (
						<Link
							key={route.href}
							href={route.href}
							className={cn(
								"flex items-center gap-x-2 text-slate-300 text-sm font-medium pl-6 transition-all hover:text-white hover:bg-[#1D3B57]",
								pathname === route.href
									? "text-white bg-[#1D3B57] border-r-4 border-[#FF6B00]"
									: "",
								"h-12"
							)}
						>
							<route.icon className="h-5 w-5" />
							{route.label}
						</Link>
					))}
				</div>
				<div className="mt-auto p-6">
					<button
						onClick={async () => {
							await authClient.signOut();
							router.push("/sign-in");
						}}
						className="flex items-center gap-x-2 text-slate-300 text-sm font-medium transition-all hover:text-[#FF6B00]"
					>
							<LogOut className="h-5 w-5" />
							Cerrar sesión
					</button>
				</div>
			</div>

			{/* Mobile Bottom Tabs */}
			<div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#0F2942] border-t border-[#29445D] flex justify-around items-center h-16">
				{routes.map((route) => (
					<Link
						key={route.href}
						href={route.href}
						className={cn(
							"flex flex-col items-center justify-center text-slate-300 text-xs font-medium transition-all",
							pathname === route.href ? "text-[#FF6B00]" : "",
							"py-1 flex-1"
						)}
					>
						<route.icon
							className={cn(
								"h-6 w-6 mb-1",
								pathname === route.href ? "text-[#FF6B00]" : "text-slate-300"
							)}
						/>
						{route.label}
					</Link>
				))}
			</div>
		</>
	);
};