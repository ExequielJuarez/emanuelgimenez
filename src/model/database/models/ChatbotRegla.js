// Regla de un chatbot: palabras clave → respuesta
module.exports = (sequelize, DataTypes) => {
  const ChatbotRegla = sequelize.define(
    "ChatbotRegla",
    {
      id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true, autoIncrement: true },
      chatbot_id: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false },
      palabras: { type: DataTypes.STRING(255), allowNull: false },
      coincidencia: { type: DataTypes.ENUM("contiene", "exacta", "empieza"), allowNull: false, defaultValue: "contiene" },
      respuesta: { type: DataTypes.TEXT, allowNull: false },
      orden: { type: DataTypes.SMALLINT.UNSIGNED, allowNull: false, defaultValue: 0 },
      activa: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    },
    { tableName: "chatbot_regla" }
  );
  ChatbotRegla.associate = (db) => {
    ChatbotRegla.belongsTo(db.Chatbot, { as: "chatbot", foreignKey: "chatbot_id" });
  };
  return ChatbotRegla;
};
