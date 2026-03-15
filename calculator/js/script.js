/**
 * Calculator Application
 * A fully-featured calculator with state management, arithmetic operations,
 * keyboard support, and accessibility features
 */

class Calculator {
    constructor() {
        // DOM elements
        this.displayCurrent = document.getElementById('display') || document.querySelector('.display');
        this.displayPrevious = document.querySelector('.display-previous');
        this.buttons = document.querySelector('.buttons');

        // State management
        this.currentInput = '0';
        this.previousInput = '';
        this.operator = null;
        this.shouldResetDisplay = false;

        // Initialize
        this.initializeEventListeners();
        this.initializeKeyboardSupport();
        this.updateDisplay();
    }

    /**
     * Initialize button click event listeners
     */
    initializeEventListeners() {
        // Number buttons (0-9)
        for (let i = 0; i <= 9; i++) {
            const button = document.getElementById(`btn-${i}`);
            if (button) {
                button.addEventListener('click', () => this.handleNumberInput(i.toString()));
            }
        }

        // Decimal point button
        const decimalButton = document.getElementById('btn-decimal') || document.querySelector('.decimal');
        if (decimalButton) {
            decimalButton.addEventListener('click', () => this.handleNumberInput('.'));
        }

        // Operator buttons
        const operatorButtons = document.querySelectorAll('.operator');
        operatorButtons.forEach(button => {
            const op = button.dataset.operator || button.textContent.trim();
            button.addEventListener('click', () => this.handleOperator(op));
        });

        // Equals button
        const equalsButton = document.querySelector('.equals');
        if (equalsButton) {
            equalsButton.addEventListener('click', () => this.handleEquals());
        }

        // Clear button
        const clearButton = document.querySelector('.clear');
        if (clearButton) {
            clearButton.addEventListener('click', () => this.handleClear());
        }

        // Delete button (if exists)
        const deleteButton = document.querySelector('[data-action="delete"]');
        if (deleteButton) {
            deleteButton.addEventListener('click', () => this.delete());
        }

        // Percent button (if exists)
        const percentButton = document.querySelector('[data-action="percent"]');
        if (percentButton) {
            percentButton.addEventListener('click', () => this.percent());
        }

        // Fallback: delegate button clicks
        if (this.buttons) {
            this.buttons.addEventListener('click', (e) => {
                if (!e.target.classList.contains('btn')) return;
                const action = e.target.dataset.action;
                
                if (action === 'number') {
                    this.handleNumberInput(e.target.dataset.number);
                } else if (action === 'decimal') {
                    this.handleNumberInput('.');
                } else if (action === 'operator') {
                    this.handleOperator(e.target.dataset.operator);
                } else if (action === 'equals') {
                    this.handleEquals();
                } else if (action === 'clear') {
                    this.handleClear();
                } else if (action === 'delete') {
                    this.delete();
                } else if (action === 'percent') {
                    this.percent();
                }
            });
        }
    }

    /**
     * Initialize keyboard support
     */
    initializeKeyboardSupport() {
        document.addEventListener('keydown', (event) => {
            const key = event.key;

            // Prevent default behavior for calculator keys
            if (/^[0-9+\-*/=.]$/.test(key) || key === 'Enter' || key === 'Escape' || 
                key.toLowerCase() === 'c' || key === 'Backspace' || key === 'Delete' || key === '%') {
                event.preventDefault();
            }

            // Number keys (0-9)
            if (/^[0-9]$/.test(key)) {
                this.handleNumberInput(key);
            }
            // Decimal point
            else if (key === '.') {
                this.handleNumberInput('.');
            }
            // Operators
            else if (key === '+' || key === '-' || key === '*' || key === '/') {
                this.handleOperator(key);
            }
            // Equals
            else if (key === 'Enter' || key === '=') {
                this.handleEquals();
            }
            // Clear
            else if (key === 'Escape' || key.toLowerCase() === 'c') {
                this.handleClear();
            }
            // Delete/Backspace
            else if (key === 'Backspace' || key === 'Delete') {
                this.delete();
            }
            // Percent
            else if (key === '%') {
                this.percent();
            }
        });
    }

    /**
     * Handles number and decimal point input
     * @param {string} digit - The digit or decimal point to append
     */
    handleNumberInput(digit) {
        // Reset display after an operation if needed
        if (this.shouldResetDisplay) {
            this.currentInput = '';
            this.shouldResetDisplay = false;
        }

        // Handle decimal point
        if (digit === '.') {
            // Prevent multiple decimal points
            if (this.currentInput.includes('.')) {
                return;
            }
            // If currentInput is empty or '0', start with '0.'
            if (this.currentInput === '' || this.currentInput === '0') {
                this.currentInput = '0.';
            } else {
                this.currentInput += '.';
            }
        } else {
            // Handle digit input
            // Remove leading zero if adding a new digit (but keep '0.')
            if (this.currentInput === '0') {
                this.currentInput = digit;
            } else if (this.currentInput.length < 15) {
                this.currentInput += digit;
            }
        }

        // Update the display
        this.updateDisplay();
    }

    /**
     * Handles operator button clicks
     * Stores current input as previousInput, sets the operator, and prepares for next input
     * @param {string} op - The operator (+, -, *, /)
     */
    handleOperator(op) {
        // If there's no current input, do nothing
        if (this.currentInput === '') {
            return;
        }

        // If there's already a previous input and operator, perform the calculation first
        if (this.previousInput !== '' && this.operator !== null && !this.shouldResetDisplay) {
            const result = this.calculate(this.previousInput, this.currentInput, this.operator);
            this.currentInput = result;
            this.updateDisplay();
        }

        // Store current input as previous and prepare for next input
        this.previousInput = this.currentInput;
        this.operator = op;
        this.shouldResetDisplay = true;
    }

    /**
     * Performs the actual mathematical calculation
     * Handles division by zero gracefully and manages floating-point precision
     * @param {string} prev - The first operand
     * @param {string} current - The second operand
     * @param {string} operator - The operator (+, -, *, /)
     * @returns {string} The result of the calculation as a string
     */
    calculate(prev, current, operator) {
        const prevNum = parseFloat(prev);
        const currentNum = parseFloat(current);

        // Validate inputs
        if (isNaN(prevNum) || isNaN(currentNum)) {
            return 'Error';
        }

        let result;

        switch (operator) {
            case '+':
                result = prevNum + currentNum;
                break;
            case '-':
                result = prevNum - currentNum;
                break;
            case '*':
                result = prevNum * currentNum;
                break;
            case '/':
                // Handle division by zero
                if (currentNum === 0) {
                    return 'Error';
                }
                result = prevNum / currentNum;
                break;
            default:
                return 'Error';
        }

        // Handle floating-point precision issues
        // Round to 10 decimal places to avoid precision errors
        result = Math.round(result * 10000000000) / 10000000000;

        // Remove trailing zeros after decimal point
        let resultStr = result.toString();
        if (resultStr.includes('.')) {
            resultStr = resultStr.replace(/\.?0+$/, '');
        }

        return resultStr;
    }

    /**
     * Handles equals button click
     * Performs calculation with stored state, displays result, and prepares for chaining
     */
    handleEquals() {
        // Edge case: No operator set (nothing to calculate)
        if (this.operator === null) {
            return;
        }

        // Edge case: No previous input or current input
        if (this.previousInput === '' || this.currentInput === '') {
            return;
        }

        // Perform the calculation
        const result = this.calculate(this.previousInput, this.currentInput, this.operator);

        // Reset state for next calculation while keeping result as currentInput for chaining
        this.currentInput = result;
        this.previousInput = '';
        this.operator = null;
        this.shouldResetDisplay = true;

        // Update the display
        this.updateDisplay();
    }

    /**
     * Handles clear button click
     * Resets all state and clears the display
     */
    handleClear() {
        this.resetState();
        this.updateDisplay();
    }

    /**
     * Resets the calculator state to initial values
     */
    resetState() {
        this.currentInput = '0';
        this.previousInput = '';
        this.operator = null;
        this.shouldResetDisplay = false;
    }

    /**
     * Deletes the last character from current input
     */
    delete() {
        if (this.currentInput === '0' || this.currentInput.length === 1) {
            this.currentInput = '0';
        } else {
            this.currentInput = this.currentInput.slice(0, -1);
        }
        this.updateDisplay();
    }

    /**
     * Converts current input to percentage
     */
    percent() {
        const current = parseFloat(this.currentInput);
        if (isNaN(current)) return;

        this.currentInput = (current / 100).toString();
        this.updateDisplay();
    }

    /**
     * Formats a number for display with thousands separators
     * @param {string} number - The number to format
     * @returns {string} Formatted number string
     */
    formatNumber(number) {
        if (number === 'Error' || number === '') return number;

        const stringNumber = number.toString();
        const [integer, decimal] = stringNumber.split('.');

        let formattedInteger;
        if (isNaN(parseInt(integer))) {
            formattedInteger = '';
        } else {
            formattedInteger = parseInt(integer).toLocaleString('en-US');
        }

        return decimal != null ? `${formattedInteger}.${decimal}` : formattedInteger;
    }

    /**
     * Gets the previous operation display text
     * @returns {string} Previous operation display text
     */
    getPreviousDisplayText() {
        if (this.previousInput === '' || this.operator === null) {
            return '';
        }

        const operatorSymbol = {
            '+': '+',
            '-': '−',
            '*': '×',
            '/': '÷'
        }[this.operator] || this.operator;

        return `${this.formatNumber(this.previousInput)} ${operatorSymbol}`;
    }

    /**
     * Updates the calculator display
     */
    updateDisplay() {
        const displayValue = this.currentInput || '0';
        
        if (this.displayCurrent) {
            this.displayCurrent.textContent = this.formatNumber(displayValue);
            
            // Update aria-label for screen readers
            this.displayCurrent.setAttribute('aria-label', `Current value: ${displayValue}`);
        }

        if (this.displayPrevious) {
            const previousText = this.getPreviousDisplayText();
            this.displayPrevious.textContent = previousText;
            
            if (previousText) {
                this.displayPrevious.setAttribute('aria-label', `Previous calculation: ${previousText}`);
            }
        }
    }
}

// Initialize calculator when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => new Calculator());
} else {
    new Calculator();
}