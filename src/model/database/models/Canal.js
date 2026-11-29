// Una cuenta conectada de WhatsApp, Instagram, Facebook o Telegram
module.exports = (sequelize, DataTypes) => {
  const Canal = sequelize.define(
    "Canal",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      tipo: { type: DataTypes.ENUM("whatsapp", "instagram", "facebook", "telegram", "zernio", "web"), allowNull: false },
      nombre: { type: DataTypes.STRING(80), allowNull: false },
      activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
      credenciales: { type: DataTypes.TEXT, allowNull: true }, // JSON cifrado
      identificador: { type: DataTypes.STRING(80), allowNull: true },
      estado: { type: DataTypes.ENUM("demo", "conectado", "error"), allowNull: false, defaultValue: "demo" },
      ultimo_error: { type: DataTypes.STRING(255), allowNull: true },
    },
    { tableName: "canal" }
  );
  Canal.associate = (db) => {
    Canal.hasMany(db.Contacto, { as: "contactos", foreignKey: "canal_id", onDelete: "CASCADE" });
  };
  return Canal;
};
