import React from 'react'
import CarsList from './_components/car-list'
import ListingLifecycle from './_components/listing-lifecycle'

export const metadata ={
    title: "Veylo | Administración de autos",
    description: "Administra los anuncios de vehículos.",
}

const CarsPage = () => {
  return (
    <div className='p-6'>
        <h1 className='text-2xl font-bold mb-6'>Anuncios de autos</h1>
        <div className="mb-6">
          <ListingLifecycle />
        </div>
        <CarsList />
    </div>
  )
}

export default CarsPage