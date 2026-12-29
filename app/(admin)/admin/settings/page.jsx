import { SettingsForm } from './_components/settings-form'

import React from 'react'

export const metadata ={
    title: "Veylo | Configuración",
    description: "Configura el horario y los usuarios administradores.",
}

const SettingsPage = () => {
  return (
     <div className="p-6">
      <h1 className="text-2xl font-bold mb-6">Configuración</h1>
      <SettingsForm />
    </div>
  )
}

export default SettingsPage