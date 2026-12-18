// Cuántas veces se abrió la ficha de un vehículo en la web, por día
module.exports = (sequelize, DataTypes) => {
  const VehiculoVista = sequelize.define(
    "VehiculoVista",
    {
      vehiculo_id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true },
      fecha: { type: DataTypes.DATEONLY, primaryKey: true },
      vistas: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
    },
    { tableName: "vehiculo_vista", timestamps: false }
  );
  return VehiculoVista;
};
