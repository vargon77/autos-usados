import React from 'react'
import AddCarForm from './_components/add-car-form'


export const metadata ={
    title: "Registrar vehículo | Autotianguis Metepec",
    description: "Agrega un vehículo al inventario de la agencia."
}

const AddCarPage = () => {
  return (
    <div className='p-4 pb-24 sm:p-6'>
        <AddCarForm />
    </div>
  )
}

export default AddCarPage