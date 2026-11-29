// Ajustes generales editables desde el panel (clave → valor)
module.exports = (sequelize, DataTypes) =>
  sequelize.define(
    "Configuracion",
    {
      clave: { type: DataTypes.STRING(80), primaryKey: true },
      valor: { type: DataTypes.TEXT, allowNull: true },
    },
    { tableName: "configuracion", createdAt: false }
  );
