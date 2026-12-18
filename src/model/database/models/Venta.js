// Venta de un vehículo (cierra el seguimiento del cliente)
module.exports = (sequelize, DataTypes) => {
  const Venta = sequelize.define(
    "Venta",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      contacto_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      cliente: { type: DataTypes.STRING(120), allowNull: false },
      vehiculo_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      vehiculo: { type: DataTypes.STRING(160), allowNull: false },
      precio: { type: DataTypes.DECIMAL(12, 2), allowNull: false },
      forma_pago: { type: DataTypes.ENUM("contado", "financiado", "permuta", "financiado_permuta"), allowNull: false, defaultValue: "contado" },
      vendedor_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true },
      comision: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
      fecha: { type: DataTypes.DATEONLY, allowNull: false },
      notas: { type: DataTypes.STRING(500), allowNull: true },
    },
    { tableName: "venta" }
  );
  Venta.associate = (db) => {
    Venta.belongsTo(db.Usuario, { as: "vendedor", foreignKey: "vendedor_id", constraints: false });
    Venta.belongsTo(db.Contacto, { as: "contacto", foreignKey: "contacto_id", constraints: false });
  };
  return Venta;
};
