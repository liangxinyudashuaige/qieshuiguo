import React, { useState } from 'react';
import GameScene from './components/GameScene';
import { GameState } from './types';

const App: React.FC = () => {
  const [gameState, setGameState] = useState<GameState>('MENU');
  const [score, setScore] = useState(0);
  const [finalScore, setFinalScore] = useState(0);

  const handleGameOver = (final: number) => {
    setFinalScore(final);
    setGameState('GAME_OVER');
  };

  const resetGame = () => {
    setGameState('MENU'); // Go back to menu (Earth) to restart
    setScore(0);
  };

  return (
    <div className="w-screen h-screen bg-gradient-to-b from-gray-900 to-black overflow-hidden font-sans select-none">
      
      {/* Game Scene Layer */}
      <GameScene 
        gameState={gameState}
        setGameState={setGameState}
        onScoreUpdate={setScore}
        onGameOver={handleGameOver}
      />

      {/* UI Layer */}
      <div className="absolute inset-0 pointer-events-none z-30">
        
        {/* Score Display */}
        {gameState === 'PLAYING' && (
          <div className="absolute top-8 left-1/2 transform -translate-x-1/2 text-white text-6xl font-bold drop-shadow-[0_4px_4px_rgba(0,0,0,0.8)]">
            {score}
          </div>
        )}

        {/* Menu UI */}
        {gameState === 'MENU' && (
          <div className="absolute top-1/4 w-full text-center">
             <h1 className="text-5xl md:text-7xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-green-400 to-blue-500 mb-4 drop-shadow-lg">
               Gesture Slicer
             </h1>
             <p className="text-white/80 text-xl animate-bounce mt-8">
               Slice the <span className="text-blue-400 font-bold">Earth</span> to Start
             </p>
          </div>
        )}

        {/* Game Over UI */}
        {gameState === 'GAME_OVER' && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm pointer-events-auto">
            <h2 className="text-red-500 text-6xl font-bold mb-4">GAME OVER</h2>
            <div className="text-white text-3xl mb-8">Score: {finalScore}</div>
            <button 
              onClick={resetGame}
              className="px-8 py-3 bg-white text-black font-bold rounded-full text-xl hover:bg-gray-200 transition-transform active:scale-95 shadow-lg"
            >
              Play Again
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default App;
