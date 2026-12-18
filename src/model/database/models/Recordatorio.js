// Recordatorio de seguimiento de un cliente ("volver a llamar el jueves")
module.exports = (sequelize, DataTypes) => {
  const Recordatorio = sequelize.define(
    "Recordatorio",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      contacto_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      usuario_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: true }, // quién lo tiene que hacer
      fecha: { type: DataTypes.DATE, allowNull: false },
      texto: { type: DataTypes.STRING(255), allowNull: false },
      hecho: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
      hecho_en: { type: DataTypes.DATE, allowNull: true },
    },
    { tableName: "recordatorio" }
  );
  Recordatorio.associate = (db) => {
    Recordatorio.belongsTo(db.Contacto, { as: "contacto", foreignKey: "contacto_id", constraints: false });
    Recordatorio.belongsTo(db.Usuario, { as: "usuario", foreignKey: "usuario_id", constraints: false });
  };
  return Recordatorio;
};
